import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { UserProfile } from './user-profile.entity';

@Entity()
export class UserExperience {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column()
  profileId!: string;

  @Column()
  position!: string;

  @Column()
  company!: string;

  @Column({ type: 'text', nullable: true })
  startDate?: string | null;

  @Column({ type: 'text', nullable: true })
  endDate?: string | null;

  @Column({ type: 'text', nullable: true })
  description?: string | null;

  @ManyToOne(() => UserProfile, (profile) => profile.experiences)
  @JoinColumn({ name: 'profileId' })
  profile!: UserProfile;
}
