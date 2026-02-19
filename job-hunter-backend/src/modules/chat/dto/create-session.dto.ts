import { IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateSessionDto {
  @ApiProperty({ example: 'Job search discussion', required: false })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;
}
