import { IsString, IsOptional, IsObject, IsDateString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class UpdateUnitDto {
  @ApiProperty({ example: 'A26051860', required: false })
  @IsString()
  @IsOptional()
  serial_number?: string;

  @ApiProperty({ example: 'Undercounter Chiller B610', required: false })
  @IsString()
  @IsOptional()
  model_name?: string;

  @ApiProperty({ example: { type: 'SHOWCASE', compressor: 'Embraco 1/2 HP' }, required: false })
  @IsObject()
  @IsOptional()
  specs?: any;

  @ApiProperty({ example: '2026-05-13', required: false })
  @IsDateString()
  @IsOptional()
  warranty_expiry?: string;

  @ApiProperty({ example: 'ACTIVE', required: false })
  @IsString()
  @IsOptional()
  status?: string;

  @ApiProperty({ example: 'CLI-XXXXXXX', required: false, nullable: true })
  @IsString()
  @IsOptional()
  current_client_id?: string | null;

  @ApiProperty({ example: 'Starbucks Serpong', required: false })
  @IsString()
  @IsOptional()
  outlet_branch?: string;

  @ApiProperty({ example: 'Tangerang', required: false })
  @IsString()
  @IsOptional()
  city?: string;

  @ApiProperty({ example: 'https://example.com/test_run.jpg', required: false })
  @IsString()
  @IsOptional()
  test_run_image_url?: string;

  @ApiProperty({ example: 'https://example.com/diagram.jpg', required: false })
  @IsString()
  @IsOptional()
  diagram_image_url?: string;

  @ApiProperty({ example: true, required: false })
  @IsOptional()
  iot_enabled?: boolean;

  @ApiProperty({ example: 'MODEL_A', enum: ['MODEL_A', 'MODEL_B'], required: false })
  @IsString()
  @IsOptional()
  iot_model_type?: 'MODEL_A' | 'MODEL_B';

  @ApiProperty({ example: 'IOT-A-001', required: false })
  @IsString()
  @IsOptional()
  iot_unit_id?: string;
}
