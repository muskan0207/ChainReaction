import {
  Body,
  Controller,
  ForbiddenException,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import {
  CurrentUser,
  Public,
  type AuthenticatedUser,
} from '../../common/decorators/auth.decorators';
import { LoginDto, RefreshTokenDto, RegisterDto } from './auth.dto';
import { AuthService } from './auth.service';

const REFRESH_COOKIE_NAME = 'cr_refresh_token';

function getRefreshCookieOptions() {
  const isProd = process.env.NODE_ENV === 'production';
  const rawSameSite = (process.env.COOKIE_SAME_SITE || 'lax').toLowerCase();
  const sameSite: 'lax' | 'strict' | 'none' =
    rawSameSite === 'strict' || rawSameSite === 'none' ? rawSameSite : 'lax';
  // Browsers require Secure when SameSite=None
  const secure = process.env.COOKIE_SECURE === 'true' || isProd || sameSite === 'none';
  return {
    httpOnly: true,
    secure,
    sameSite,
    path: '/',
  };
}

function setRefreshCookie(res: Response, token: string): void {
  const maxAgeMs = Number(process.env.JWT_REFRESH_TTL_DAYS || 7) * 86_400_000;
  res.cookie(REFRESH_COOKIE_NAME, token, {
    ...getRefreshCookieOptions(),
    maxAge: maxAgeMs,
  });
}

function clearRefreshCookie(res: Response): void {
  res.clearCookie(REFRESH_COOKIE_NAME, getRefreshCookieOptions());
}

function assertTrustedCookieRequest(req: Request): void {
  const xRequestedWith = req.headers['x-requested-with'];
  if (typeof xRequestedWith === 'string' && xRequestedWith.toLowerCase() === 'xmlhttprequest') {
    return;
  }

  const origin = req.headers.origin;
  const allowedOrigins = (
    process.env.CORS_ORIGINS || 'http://localhost:3000,http://localhost:5173'
  )
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  if (typeof origin === 'string' && allowedOrigins.includes(origin)) {
    return;
  }

  throw new ForbiddenException(
    'Cross-site cookie refresh blocked: missing trusted Origin or X-Requested-With header.'
  );
}

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('register')
  @ApiOperation({ summary: 'Register a new user account and default workspace' })
  async register(
    @Body() dto: RegisterDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response
  ) {
    const result = await this.authService.register(dto, {
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    });
    setRefreshCookie(res, result.refreshToken);
    return {
      accessToken: result.accessToken,
      sessionId: result.sessionId,
      user: result.user,
      workspaces: result.workspaces,
    };
  }

  @Public()
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Authenticate with email and password' })
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response
  ) {
    const result = await this.authService.login(dto, {
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    });
    setRefreshCookie(res, result.refreshToken);
    return {
      accessToken: result.accessToken,
      sessionId: result.sessionId,
      user: result.user,
      workspaces: result.workspaces,
    };
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate refresh token and issue a fresh access token' })
  async refresh(
    @Body() dto: RefreshTokenDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response
  ) {
    const cookieToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    // Always enforce CSRF origin/custom-header check whenever a refresh cookie is present,
    // preventing bypass via a dummy body refreshToken field.
    if (cookieToken) {
      assertTrustedCookieRequest(req);
    }
    const rawToken = cookieToken || dto.refreshToken || '';
    const result = await this.authService.rotateRefreshToken(rawToken, {
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    });
    setRefreshCookie(res, result.refreshToken);
    return {
      accessToken: result.accessToken,
      sessionId: result.sessionId,
      user: result.user,
      workspaces: result.workspaces,
    };
  }

  @ApiBearerAuth()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke current session and clear refresh cookie' })
  async logout(
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) res: Response
  ) {
    await this.authService.logout(user.sessionId);
    clearRefreshCookie(res);
    return { success: true };
  }

  @ApiBearerAuth()
  @Post('logout-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke all active sessions for the current user' })
  async logoutAll(
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) res: Response
  ) {
    await this.authService.logoutAll(user.userId);
    clearRefreshCookie(res);
    return { success: true };
  }
}
