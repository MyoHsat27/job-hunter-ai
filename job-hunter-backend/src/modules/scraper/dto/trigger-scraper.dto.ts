import { IsArray, IsEnum, IsOptional, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { JobSource } from '../../jobs/entities/job.entity';

export class TriggerScraperDto {
  @ApiProperty({
    enum: JobSource,
    isArray: true,
    description: 'List of sources to scrape',
    example: [JobSource.LINKEDIN, JobSource.INDEED, JobSource.JOBSDB],
    required: false,
  })
  @IsOptional()
  @IsArray()
  @IsEnum(JobSource, { each: true })
  sources?: JobSource[];

  @ApiProperty({
    description: 'Keywords to search for',
    example: 'software engineer',
    required: false,
  })
  @IsOptional()
  @IsString()
  keywords?: string;

  @ApiProperty({
    description: 'Location to search in',
    example: 'Bangkok',
    required: false,
  })
  @IsOptional()
  @IsString()
  location?: string;
}
