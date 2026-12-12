import { IsString, IsOptional, IsDateString, IsBoolean } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class UpdateServiceLogDto {
  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  status?: string;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  complaint?: string;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  issue_description?: string;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  action_taken?: string;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  technician_name?: string;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  technician_notes?: string;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  planning_notes?: string;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  internal_notes?: string;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  replaced_sparepart?: string;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  task_type?: string;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  so_number?: string;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  do_number?: string;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  warranty_status?: string;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  customer_ref_number?: string;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  spk_document_url?: string;

  @ApiProperty({ required: false })
  @IsBoolean()
  @IsOptional()
  is_allocated?: boolean;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  partnerId?: string;

  @ApiProperty({ required: false })
  @IsDateString()
  @IsOptional()
  service_date?: string;

  @ApiProperty({ required: false })
  @IsDateString()
  @IsOptional()
  scheduled_date?: string;

  @ApiProperty({ required: false })
  @IsDateString()
  @IsOptional()
  completed_at?: string;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  delivery_date?: string;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  priority?: string;
}
