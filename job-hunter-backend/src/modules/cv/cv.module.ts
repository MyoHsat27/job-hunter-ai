import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CvService } from './services/cv.service';
import { TikaExtractionService } from './services/tika-extraction.service';
import { CvController } from './controllers/cv.controller';
import { UserProfile } from '../users/entities/user-profile.entity';
import { UserExperience } from '../users/entities/user-experience.entity';

import { UserCvChunk } from '../users/entities/user-cv-chunk.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([UserProfile, UserExperience, UserCvChunk]),
  ],
  controllers: [CvController],
  providers: [CvService, TikaExtractionService],
})
export class CvModule {}
