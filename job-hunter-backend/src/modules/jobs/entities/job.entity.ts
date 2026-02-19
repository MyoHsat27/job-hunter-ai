import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
  Index,
} from 'typeorm';
import { Application } from '../../applications/entities/application.entity';

export enum JobSource {
  LINKEDIN = 'LINKEDIN',
  INDEED = 'INDEED',
  JOBSDB = 'JOBSDB',
  MANUAL = 'MANUAL',
}

@Entity()
export class Job {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column()
  title!: string;

  @Column({ type: 'text' })
  description!: string;

  @Column()
  company!: string;

  @Column({ unique: true })
  url!: string;

  @Column({ nullable: true })
  location?: string;

  @Column({ nullable: true })
  salary?: string;

  @Column({ nullable: true })
  employmentType?: string;

  @Column({
    type: 'enum',
    enum: JobSource,
    default: JobSource.MANUAL,
  })
  source!: JobSource;

  @Column({ nullable: true })
  sourceId?: string;

  @Index()
  @Column({ nullable: true })
  contentHash?: string;

  @Column('simple-array', { nullable: true })
  keywords?: string[];

  @CreateDateColumn()
  postedAt!: Date;

  @Column({ type: 'timestamp', nullable: true })
  scrapedAt?: Date;

  @UpdateDateColumn()
  updatedAt!: Date;

  @Column({ type: 'vector', nullable: true })
  embedding?: string;

  @Column({ type: 'timestamp', nullable: true })
  esIndexedAt?: Date;

  @OneToMany(() => Application, (application) => application.job)
  applications?: Application[];
}
