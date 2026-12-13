import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class RegisterDto {
  @ApiProperty({ example: 'architect@acme.io' })
  @IsEmail()
  @MaxLength(160)
  email: string;

  @ApiProperty({ example: 'StrongPassphrase!2026', minLength: 10 })
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  password: string;

  @ApiProperty({ example: 'Maya Lin' })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  displayName: string;

  @ApiProperty({ required: false, example: 'Core Reliability Team' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  workspaceName?: string;
}

export class LoginDto {
  @ApiProperty({ example: 'architect@acme.io' })
  @IsEmail()
  email: string;

  @ApiProperty({ example: 'StrongPassphrase!2026' })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password: string;
}

export class RefreshTokenDto {
  @ApiProperty({ required: false, description: 'Optional when sent via HttpOnly refresh cookie' })
  @IsOptional()
  @IsString()
  refreshToken?: string;
}

export class UpdateProfileDto {
  @ApiProperty({ required: false, example: 'Maya Lin' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  displayName?: string;

  @ApiProperty({ required: false, example: '#22D3EE' })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  avatarColor?: string;
}
