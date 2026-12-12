import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import * as mqtt from 'mqtt';
import { IotService } from './iot.service';

@Injectable()
export class MqttService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MqttService.name);
  private client!: mqtt.MqttClient;
  private readonly brokerUrl = 'mqtt://broker.hivemq.com:1883';
  private readonly topic = 'holicindo/units/+/telemetry';

  constructor(private readonly iotService: IotService) {}

  onModuleInit() {
    this.connect();
  }

  onModuleDestroy() {
    if (this.client) {
      this.client.end();
    }
  }

  private connect() {
    this.logger.log(`Menghubungkan ke MQTT Broker: ${this.brokerUrl}`);

    this.client = mqtt.connect(this.brokerUrl, {
      clientId: `holicindo-backend-${Math.random().toString(16).slice(2, 8)}`,
      reconnectPeriod: 5000, // Auto-reconnect setiap 5 detik jika terputus
      connectTimeout: 30000,
      family: 4, // Force IPv4 to avoid IPv6 connection issues on broker.hivemq.com
    } as any);

    this.client.on('connect', () => {
      this.logger.log('✅ MQTT Broker terkoneksi!');
      this.client.subscribe(this.topic, (err) => {
        if (err) {
          this.logger.error(`Gagal subscribe ke topik: ${err.message}`);
        } else {
          this.logger.log(`📡 Berhasil subscribe ke topik: ${this.topic}`);
        }
      });
    });

    this.client.on('message', (topic: string, payload: Buffer) => {
      try {
        const data = JSON.parse(payload.toString());
        
        // Debug: Log raw payload untuk unit tertentu
        if (data.unitId === 'A26051860' || data.unitId === '205040709DE4') {
          this.logger.log(`🔍 [DEBUG ${data.unitId}] Raw payload: ${payload.toString()}`);
        }
        
        const doorStatus = [
          data.isDoor1Open !== undefined ? (data.isDoor1Open ? 'P1:OPEN' : 'P1:CLOSED') : null,
          data.isDoor2Open !== undefined ? (data.isDoor2Open ? 'P2:OPEN' : 'P2:CLOSED') : null,
          data.isDoor3Open !== undefined ? (data.isDoor3Open ? 'P3:OPEN' : 'P3:CLOSED') : null,
          data.isDoor4Open !== undefined ? (data.isDoor4Open ? 'P4:OPEN' : 'P4:CLOSED') : null,
        ].filter(Boolean).join(' | ');

        // Build temperature sensors array dynamically based on available data
        const tempSensors: string[] = [];
        
        // Kabinet sensors (1-3)
        if (data.tempCabinet !== undefined && data.tempCabinet !== -127) {
          tempSensors.push(`Kabinet: ${data.tempCabinet}°C`);
        }
        if (data.tempCabinet2 !== undefined && data.tempCabinet2 !== -127) {
          tempSensors.push(`Kabinet2: ${data.tempCabinet2}°C`);
        }
        if (data.tempCabinet3 !== undefined && data.tempCabinet3 !== -127) {
          tempSensors.push(`Kabinet3: ${data.tempCabinet3}°C`);
        }

        // Evaporator sensors (1-3)
        if (data.tempEvaporator !== undefined && data.tempEvaporator !== -127) {
          tempSensors.push(`Evap: ${data.tempEvaporator}°C`);
        }
        if (data.tempEvaporator2 !== undefined && data.tempEvaporator2 !== -127) {
          tempSensors.push(`Evap2: ${data.tempEvaporator2}°C`);
        }
        if (data.tempEvaporator3 !== undefined && data.tempEvaporator3 !== -127) {
          tempSensors.push(`Evap3: ${data.tempEvaporator3}°C`);
        }

        // Condenser sensors (1-2)
        if (data.tempCondenser !== undefined && data.tempCondenser !== -127) {
          tempSensors.push(`Cond: ${data.tempCondenser}°C`);
        }
        if (data.tempCondenser2 !== undefined && data.tempCondenser2 !== -127) {
          tempSensors.push(`Cond2: ${data.tempCondenser2}°C`);
        }

        const tempStatus = tempSensors.length > 0 ? tempSensors.join(' | ') : '—';

        this.logger.log(`📡 [MQTT TELEMETRY] SN: ${data.unitId} | Suhu: [${tempStatus}] | Pintu: [${doorStatus}] | Volt: ${data.voltage}V`);

        // Teruskan ke IoT Service untuk diproses
        this.iotService.processTelemetry(data).catch((err) => {
          this.logger.error(`Error memproses telemetry: ${err.message}`);
        });
      } catch (err) {
        this.logger.error(`Gagal parse JSON dari topik [${topic}]: ${payload.toString()}`);
      }
    });

    this.client.on('reconnect', () => {
      this.logger.warn('🔄 Mencoba reconnect ke MQTT Broker...');
    });

    this.client.on('error', (err: Error) => {
      this.logger.error(`MQTT Error: ${err.message}`);
    });

    this.client.on('offline', () => {
      this.logger.warn('📵 MQTT Client offline.');
    });
  }
}
