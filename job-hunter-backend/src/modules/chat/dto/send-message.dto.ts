import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class SendMessageDto {
  @ApiProperty({ example: 'Find me senior backend engineer jobs in Bangkok' })
  @IsNotEmpty()
  @IsString()
  @MaxLength(4000)
  content!: string;
}
