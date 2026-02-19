import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { User } from './user.entity';

@Entity()
export class UserCvChunk {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  userId: string;

  @Index()
  @Column()
  chunkIndex: number;

  @Column('text')
  text: string;

  @Column({ type: 'vector', nullable: true })
  vector: string;

  @ManyToOne(() => User, (user) => user.cvChunks, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;
}
