import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../entities/user.entity';
import { UserProfile } from '../entities/user-profile.entity';
import { UserExperience } from '../entities/user-experience.entity';
import { CreateUserDto } from '../dto/create-user.dto';
import { UpdateProfileDto } from '../dto/update-profile.dto';

import * as bcrypt from 'bcrypt';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private usersRepository: Repository<User>,
    @InjectRepository(UserProfile)
    private profileRepository: Repository<UserProfile>,
    @InjectRepository(UserExperience)
    private experienceRepository: Repository<UserExperience>,
  ) {}

  async create(createUserDto: CreateUserDto): Promise<User> {
    const hashedPassword = await bcrypt.hash(createUserDto.password, 10);
    const user = this.usersRepository.create({
      ...createUserDto,
      password: hashedPassword,
    });
    return this.usersRepository.save(user);
  }

  async findOne(email: string): Promise<User | null> {
    return this.usersRepository.findOne({
      where: { email },
      relations: ['profile'],
    });
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.usersRepository.findOne({ where: { email } });
  }

  async findById(id: string): Promise<User | null> {
    return this.usersRepository.findOne({
      where: { id },
      relations: ['profile', 'profile.experiences'],
    });
  }

  async updateProfile(
    userId: string,
    dto: UpdateProfileDto,
  ): Promise<UserProfile> {
    let profile = await this.profileRepository.findOne({
      where: { userId },
      relations: ['experiences'],
    });

    if (!profile) {
      profile = this.profileRepository.create({ userId });
      profile = await this.profileRepository.save(profile);
    }

    profile.name = dto.name ?? profile.name;
    profile.description = dto.description ?? profile.description;
    profile.positionTitle = dto.positionTitle ?? profile.positionTitle;

    if (dto.experiences !== undefined) {
      await this.experienceRepository.delete({ profileId: profile.id });

      profile.experiences = await this.experienceRepository.save(
        dto.experiences.map((exp) =>
          this.experienceRepository.create({ ...exp, profileId: profile.id }),
        ),
      );
    }

    return this.profileRepository.save(profile);
  }
}
