import { ApiProperty } from '@nestjs/swagger';
import { WorkspaceRole } from '@prisma/client';
import { IsEmail, IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateWorkspaceDto {
  @ApiProperty({ example: 'Platform Infrastructure' })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name: string;

  @ApiProperty({ required: false, example: 'Shared cloud dependency topologies' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;
}

export class InviteMemberDto {
  @ApiProperty({ example: 'sre@acme.io' })
  @IsEmail()
  email: string;

  @ApiProperty({ enum: WorkspaceRole, default: WorkspaceRole.EDITOR })
  @IsEnum(WorkspaceRole)
  role: WorkspaceRole;
}

export class AcceptInvitationDto {
  @ApiProperty({ description: 'Invitation token issued by a workspace owner' })
  @IsString()
  @MinLength(16)
  @MaxLength(200)
  token: string;
}

export class UpdateMemberRoleDto {
  @ApiProperty({ enum: WorkspaceRole })
  @IsEnum(WorkspaceRole)
  role: WorkspaceRole;
}
