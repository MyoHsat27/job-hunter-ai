import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToOne,
  OneToMany,
} from 'typeorm';
import { UserProfile } from './user-profile.entity';
import { Application } from '../../applications/entities/application.entity';
import { UserCvChunk } from './user-cv-chunk.entity';
import { ChatSession } from '../../chat/entities/chat-session.entity';

@Entity()
export class User {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ unique: true })
  email!: string;

  @Column()
  password!: string;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;

  @OneToOne(() => UserProfile, (profile) => profile.user, { cascade: true })
  profile?: UserProfile;

  @OneToMany(() => Application, (application) => application.user)
  applications?: Application[];

  @OneToMany(() => UserCvChunk, (cvChunk) => cvChunk.user)
  cvChunks?: UserCvChunk[];

  @OneToMany(() => ChatSession, (session) => session.user)
  chatSessions?: ChatSession[];
}
