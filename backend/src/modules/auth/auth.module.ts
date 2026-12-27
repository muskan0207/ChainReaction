import crypto from 'crypto';
import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { isWeakOrPlaceholderSecret } from '../../common/env-validation';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

const ephemeralFallbackSecret = crypto.randomBytes(32).toString('hex');

@Global()
@Module({
  imports: [
    JwtModule.registerAsync({
      useFactory: () => {
        const secret = process.env.JWT_ACCESS_SECRET?.trim();
        if (process.env.NODE_ENV === 'production' && isWeakOrPlaceholderSecret(secret)) {
          throw new Error(
            'JWT_ACCESS_SECRET (minimum 32 chars, non-placeholder) must be set in production.'
          );
        }
        return {
          secret: secret || ephemeralFallbackSecret,
          signOptions: {
            expiresIn: Number(process.env.JWT_ACCESS_TTL_SECONDS || 900),
          },
        };
      },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService],
  exports: [AuthService, JwtModule],
})
export class AuthModule {}
