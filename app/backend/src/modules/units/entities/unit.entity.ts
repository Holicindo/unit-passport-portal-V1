import { Entity, PrimaryColumn, Column, ManyToOne, OneToMany, CreateDateColumn, UpdateDateColumn, Index, BeforeInsert } from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';
import { generatePrefixedId } from '../../../common/utils/id-generator';
import { Client } from '../../clients/entities/client.entity';
import { ServiceLog } from '../../service-logs/entities/service-log.entity';
import { Warranty } from '../../warranties/entities/warranty.entity';
import { OwnershipHistory } from '../../ownership/entities/ownership-history.entity';

@Entity('units')
export class Unit {
  @PrimaryColumn()
  id!: string;

  @BeforeInsert()
  generateId() {
    if (!this.id) {
      this.id = generatePrefixedId('UNT');
    }
  }

  @Index({ unique: true })
  @Column()
  serial_number!: string;

  @Column()
  model_name!: string;

  @Column({ type: 'jsonb', default: {} })
  specs!: any;

  @Index({ unique: true })
  @Column()
  qr_token!: string;

  @ApiProperty({ example: 'https://example.com/diagram.pdf', required: false })
  @Column({ nullable: true })
  exploded_view_url?: string;

  @ApiProperty({ example: 'https://example.com/circuit.pdf', required: false })
  @Column({ nullable: true })
  circuit_diagram_url?: string;

  @ApiProperty({ example: 'https://example.com/test_run.jpg', required: false })
  @Column({ nullable: true })
  test_run_image_url?: string;

  @ApiProperty({ example: 'https://example.com/diagram.jpg', required: false })
  @Column({ nullable: true })
  diagram_image_url?: string;

  @ManyToOne(() => Client, (client) => client.units, { nullable: true })
  current_client?: Client | null;

  @Column({ nullable: true })
  outlet_branch!: string;

  @Column({ nullable: true })
  city!: string;

  @Column({ type: 'date', nullable: true })
  production_date!: Date;

  @Column({ type: 'date', nullable: true })
  warranty_expiry!: Date;

  @Column({ default: 'ACTIVE' })
  status!: string;

  // --- IoT Configuration & Real-Time State ---
  @Column({ default: false })
  iot_enabled!: boolean;

  @Column({ nullable: true })
  iot_model_type?: 'MODEL_A' | 'MODEL_B';

  // Diisi oleh Admin saat mendaftarkan alat IoT ke unit ini (Contoh: "IOT-A-001" atau "HC-0001")
  @Column({ nullable: true })
  iot_unit_id?: string;

  @Column({ type: 'float', nullable: true })
  last_temp_cabinet?: number;

  @Column({ type: 'float', nullable: true })
  last_temp_evaporator?: number;

  @Column({ type: 'float', nullable: true })
  last_temp_condenser?: number;

  // Sensor tambahan untuk Model A (Evap 2 & Cabinet 2) & Model B (Evap 2,3, Cabinet 2,3, Condenser 2)
  @Column({ type: 'float', nullable: true })
  last_temp_evaporator2?: number;

  @Column({ type: 'float', nullable: true })
  last_temp_evaporator3?: number;

  @Column({ type: 'float', nullable: true })
  last_temp_cabinet2?: number;

  @Column({ type: 'float', nullable: true })
  last_temp_cabinet3?: number;

  @Column({ type: 'float', nullable: true })
  last_temp_condenser2?: number;

  @Column({ type: 'float', nullable: true })
  last_voltage?: number;

  @Column({ type: 'float', nullable: true })
  last_power?: number;

  @Column({ nullable: true })
  is_door1_open?: boolean;

  @Column({ nullable: true })
  is_door2_open?: boolean;

  @Column({ nullable: true })
  is_door3_open?: boolean;

  @Column({ nullable: true })
  is_door4_open?: boolean;

  @Column({ type: 'timestamp', nullable: true })
  door_opened_at?: Date;

  @Column({ type: 'timestamp', nullable: true })
  last_seen_at?: Date;

  // --- Health Score V2 Configuration & Baseline ---
  @Column({ type: 'timestamp', nullable: true })
  commissioning_date?: Date;

  @Column({ type: 'float', default: 0 })
  cal_temp_cabinet_offset!: number;

  @Column({ type: 'float', default: 0 })
  cal_temp_evap_offset!: number;

  @Column({ type: 'float', default: 0 })
  cal_temp_condenser_offset!: number;

  @Column({ type: 'float', default: 0 })
  cal_voltage_offset!: number;

  @Column({ type: 'float', default: 1 })
  cal_power_slope!: number;

  @Column({ type: 'float', nullable: true })
  target_temp_min?: number;

  @Column({ type: 'float', nullable: true })
  target_temp_max?: number;

  @Column({ type: 'float', default: 1.5 })
  compressor_normal_ampere!: number;

  @Column({ type: 'float', default: 0.3 })
  ampere_tolerance!: number;

  @OneToMany(() => ServiceLog, (log) => log.unit)
  service_logs!: ServiceLog[];

  @OneToMany(() => Warranty, (warranty) => warranty.unit)
  warranties!: Warranty[];

  @OneToMany(() => OwnershipHistory, (history) => history.unit)
  ownership_history!: OwnershipHistory[];

  @CreateDateColumn()
  created_at!: Date;

  @UpdateDateColumn()
  updated_at!: Date;
}
