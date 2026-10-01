export type ThreatSeverity = 'low' | 'medium' | 'high' | 'critical';
export type ThreatType =
  | 'DDoS Attack'
  | 'IAM Misuse'
  | 'Misconfigured S3 Bucket'
  | 'Privilege Escalation'
  | 'Anomalous API Access';

export interface ThreatEvent {
  id: string;
  lat: number;
  lng: number;
  region: string;
  type: ThreatType;
  severity: ThreatSeverity;
  sourceIp: string;
  targetWorkload: string;
  trustScore: number;
  timestamp: Date;
  country: string;
}

const now = new Date();
const minsAgo = (m: number) => new Date(now.getTime() - m * 60 * 1000);

function randomIp() {
  return `${Math.floor(Math.random() * 223) + 1}.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}`;
}

export const INITIAL_THREAT_EVENTS: ThreatEvent[] = [
  // US East (Virginia)
  { id: 'evt-001', lat: 38.9, lng: -77.0, region: 'us-east-1', type: 'DDoS Attack', severity: 'critical', sourceIp: '45.134.144.22', targetWorkload: 'prod-api-gateway', trustScore: 12, timestamp: minsAgo(2), country: 'USA' },
  { id: 'evt-002', lat: 39.5, lng: -77.4, region: 'us-east-1', type: 'IAM Misuse', severity: 'high', sourceIp: '192.168.41.12', targetWorkload: 'iam-admin-role', trustScore: 28, timestamp: minsAgo(7), country: 'USA' },
  { id: 'evt-003', lat: 37.8, lng: -78.1, region: 'us-east-1', type: 'Misconfigured S3 Bucket', severity: 'medium', sourceIp: '10.0.2.44', targetWorkload: 's3://prod-backup-2024', trustScore: 55, timestamp: minsAgo(23), country: 'USA' },
  { id: 'evt-004', lat: 40.1, lng: -74.9, region: 'us-east-1', type: 'Anomalous API Access', severity: 'low', sourceIp: '172.16.0.9', targetWorkload: 'internal-reporting-svc', trustScore: 72, timestamp: minsAgo(44), country: 'USA' },
  { id: 'evt-005', lat: 38.5, lng: -76.8, region: 'us-east-1', type: 'Privilege Escalation', severity: 'critical', sourceIp: '91.108.4.18', targetWorkload: 'k8s-cluster-prod', trustScore: 8, timestamp: minsAgo(1), country: 'USA' },

  // US West (Oregon)
  { id: 'evt-006', lat: 45.5, lng: -122.6, region: 'us-west-2', type: 'DDoS Attack', severity: 'high', sourceIp: '5.188.206.17', targetWorkload: 'cdn-edge-cluster', trustScore: 19, timestamp: minsAgo(5), country: 'USA' },
  { id: 'evt-007', lat: 44.8, lng: -123.1, region: 'us-west-2', type: 'Anomalous API Access', severity: 'medium', sourceIp: '185.220.101.8', targetWorkload: 'payments-microservice', trustScore: 41, timestamp: minsAgo(18), country: 'USA' },
  { id: 'evt-008', lat: 47.6, lng: -122.3, region: 'us-west-2', type: 'Misconfigured S3 Bucket', severity: 'low', sourceIp: '10.1.5.22', targetWorkload: 's3://ml-training-data', trustScore: 68, timestamp: minsAgo(55), country: 'USA' },

  // EU West (Ireland)
  { id: 'evt-009', lat: 53.3, lng: -6.2, region: 'eu-west-1', type: 'IAM Misuse', severity: 'critical', sourceIp: '194.165.16.77', targetWorkload: 'eu-prod-db-cluster', trustScore: 5, timestamp: minsAgo(3), country: 'Ireland' },
  { id: 'evt-010', lat: 52.5, lng: -7.1, region: 'eu-west-1', type: 'Privilege Escalation', severity: 'high', sourceIp: '185.234.219.9', targetWorkload: 'eks-eu-west-1', trustScore: 22, timestamp: minsAgo(11), country: 'Ireland' },
  { id: 'evt-011', lat: 54.0, lng: -5.8, region: 'eu-west-1', type: 'Anomalous API Access', severity: 'medium', sourceIp: '10.2.3.88', targetWorkload: 'graphql-api-eu', trustScore: 49, timestamp: minsAgo(33), country: 'Ireland' },
  { id: 'evt-012', lat: 53.8, lng: -6.5, region: 'eu-west-1', type: 'DDoS Attack', severity: 'low', sourceIp: '45.142.212.34', targetWorkload: 'static-assets-cdn', trustScore: 81, timestamp: minsAgo(58), country: 'Ireland' },

  // EU Central (Frankfurt)
  { id: 'evt-013', lat: 50.1, lng: 8.7, region: 'eu-central-1', type: 'Misconfigured S3 Bucket', severity: 'critical', sourceIp: '136.144.49.99', targetWorkload: 's3://eu-compliance-docs', trustScore: 11, timestamp: minsAgo(4), country: 'Germany' },
  { id: 'evt-014', lat: 48.8, lng: 9.2, region: 'eu-central-1', type: 'IAM Misuse', severity: 'high', sourceIp: '92.223.89.14', targetWorkload: 'lambda-eu-auth', trustScore: 31, timestamp: minsAgo(16), country: 'Germany' },
  { id: 'evt-015', lat: 51.5, lng: 7.4, region: 'eu-central-1', type: 'DDoS Attack', severity: 'medium', sourceIp: '77.88.8.9', targetWorkload: 'frontend-eu-elb', trustScore: 53, timestamp: minsAgo(40), country: 'Germany' },

  // AP Southeast (Singapore)
  { id: 'evt-016', lat: 1.35, lng: 103.8, region: 'ap-southeast-1', type: 'Privilege Escalation', severity: 'critical', sourceIp: '103.28.54.12', targetWorkload: 'root-account-sg', trustScore: 3, timestamp: minsAgo(1), country: 'Singapore' },
  { id: 'evt-017', lat: 1.28, lng: 103.6, region: 'ap-southeast-1', type: 'Anomalous API Access', severity: 'high', sourceIp: '58.177.72.218', targetWorkload: 'fintech-api-sg', trustScore: 25, timestamp: minsAgo(9), country: 'Singapore' },
  { id: 'evt-018', lat: 1.41, lng: 103.9, region: 'ap-southeast-1', type: 'DDoS Attack', severity: 'medium', sourceIp: '118.70.177.25', targetWorkload: 'gaming-cdn-sg', trustScore: 44, timestamp: minsAgo(27), country: 'Singapore' },
  { id: 'evt-019', lat: 1.30, lng: 104.0, region: 'ap-southeast-1', type: 'Misconfigured S3 Bucket', severity: 'low', sourceIp: '10.3.0.5', targetWorkload: 's3://sg-user-uploads', trustScore: 76, timestamp: minsAgo(52), country: 'Singapore' },

  // AP Northeast (Tokyo)
  { id: 'evt-020', lat: 35.7, lng: 139.7, region: 'ap-northeast-1', type: 'IAM Misuse', severity: 'critical', sourceIp: '49.212.185.150', targetWorkload: 'japan-prod-eks', trustScore: 7, timestamp: minsAgo(2), country: 'Japan' },
  { id: 'evt-021', lat: 35.4, lng: 139.5, region: 'ap-northeast-1', type: 'Privilege Escalation', severity: 'high', sourceIp: '202.26.135.9', targetWorkload: 'jp-admin-console', trustScore: 16, timestamp: minsAgo(14), country: 'Japan' },
  { id: 'evt-022', lat: 34.7, lng: 135.5, region: 'ap-northeast-1', type: 'Anomalous API Access', severity: 'medium', sourceIp: '153.120.7.118', targetWorkload: 'analytics-svc-jp', trustScore: 47, timestamp: minsAgo(38), country: 'Japan' },

  // AP South (Mumbai)
  { id: 'evt-023', lat: 19.1, lng: 72.9, region: 'ap-south-1', type: 'DDoS Attack', severity: 'critical', sourceIp: '182.74.246.88', targetWorkload: 'in-api-gw-prod', trustScore: 9, timestamp: minsAgo(3), country: 'India' },
  { id: 'evt-024', lat: 12.9, lng: 77.6, region: 'ap-south-1', type: 'Misconfigured S3 Bucket', severity: 'high', sourceIp: '117.200.250.12', targetWorkload: 's3://in-telemetry-raw', trustScore: 20, timestamp: minsAgo(19), country: 'India' },
  { id: 'evt-025', lat: 22.6, lng: 88.4, region: 'ap-south-1', type: 'IAM Misuse', severity: 'medium', sourceIp: '103.10.197.144', targetWorkload: 'iam-devops-in', trustScore: 56, timestamp: minsAgo(42), country: 'India' },

  // SA East (São Paulo)
  { id: 'evt-026', lat: -23.5, lng: -46.6, region: 'sa-east-1', type: 'Privilege Escalation', severity: 'high', sourceIp: '191.241.74.38', targetWorkload: 'br-prod-db', trustScore: 23, timestamp: minsAgo(8), country: 'Brazil' },
  { id: 'evt-027', lat: -22.9, lng: -43.2, region: 'sa-east-1', type: 'Anomalous API Access', severity: 'medium', sourceIp: '177.23.218.200', targetWorkload: 'pix-payment-svc', trustScore: 50, timestamp: minsAgo(31), country: 'Brazil' },
  { id: 'evt-028', lat: -25.4, lng: -49.3, region: 'sa-east-1', type: 'DDoS Attack', severity: 'low', sourceIp: '186.215.73.18', targetWorkload: 'br-cdn-static', trustScore: 70, timestamp: minsAgo(59), country: 'Brazil' },

  // CA Central (Canada)
  { id: 'evt-029', lat: 43.7, lng: -79.4, region: 'ca-central-1', type: 'IAM Misuse', severity: 'high', sourceIp: '206.108.24.7', targetWorkload: 'ca-compliance-svc', trustScore: 27, timestamp: minsAgo(12), country: 'Canada' },
  { id: 'evt-030', lat: 45.5, lng: -73.6, region: 'ca-central-1', type: 'Misconfigured S3 Bucket', severity: 'medium', sourceIp: '192.16.128.240', targetWorkload: 's3://ca-pii-backup', trustScore: 45, timestamp: minsAgo(36), country: 'Canada' },

  // ME South (Bahrain)
  { id: 'evt-031', lat: 26.2, lng: 50.6, region: 'me-south-1', type: 'Privilege Escalation', severity: 'critical', sourceIp: '37.139.4.115', targetWorkload: 'bh-prod-cluster', trustScore: 6, timestamp: minsAgo(2), country: 'Bahrain' },
  { id: 'evt-032', lat: 25.3, lng: 51.5, region: 'me-south-1', type: 'DDoS Attack', severity: 'high', sourceIp: '185.117.154.7', targetWorkload: 'me-api-loadbalancer', trustScore: 18, timestamp: minsAgo(13), country: 'Qatar' },

  // AF South (Cape Town)
  { id: 'evt-033', lat: -33.9, lng: 18.4, region: 'af-south-1', type: 'Anomalous API Access', severity: 'medium', sourceIp: '41.198.0.12', targetWorkload: 'za-analytics-svc', trustScore: 52, timestamp: minsAgo(28), country: 'South Africa' },
  { id: 'evt-034', lat: -26.2, lng: 28.0, region: 'af-south-1', type: 'IAM Misuse', severity: 'low', sourceIp: '197.245.8.90', targetWorkload: 'za-data-pipeline', trustScore: 66, timestamp: minsAgo(51), country: 'South Africa' },

  // EU North (Stockholm)
  { id: 'evt-035', lat: 59.3, lng: 18.1, region: 'eu-north-1', type: 'Misconfigured S3 Bucket', severity: 'critical', sourceIp: '217.161.52.14', targetWorkload: 's3://se-gdpr-data', trustScore: 4, timestamp: minsAgo(1), country: 'Sweden' },
  { id: 'evt-036', lat: 60.2, lng: 24.9, region: 'eu-north-1', type: 'DDoS Attack', severity: 'medium', sourceIp: '91.148.117.22', targetWorkload: 'nordic-cdn', trustScore: 48, timestamp: minsAgo(35), country: 'Finland' },

  // AP East (Hong Kong)
  { id: 'evt-037', lat: 22.3, lng: 114.2, region: 'ap-east-1', type: 'Privilege Escalation', severity: 'high', sourceIp: '119.28.79.111', targetWorkload: 'hk-prod-rds', trustScore: 17, timestamp: minsAgo(10), country: 'Hong Kong' },
  { id: 'evt-038', lat: 22.5, lng: 113.9, region: 'ap-east-1', type: 'IAM Misuse', severity: 'medium', sourceIp: '203.195.204.78', targetWorkload: 'sz-dev-eks', trustScore: 43, timestamp: minsAgo(30), country: 'China' },

  // US Gov East
  { id: 'evt-039', lat: 36.2, lng: -86.8, region: 'us-gov-east-1', type: 'DDoS Attack', severity: 'critical', sourceIp: '162.247.74.202', targetWorkload: 'gov-api-endpoint', trustScore: 2, timestamp: minsAgo(1), country: 'USA' },
  { id: 'evt-040', lat: 38.0, lng: -84.5, region: 'us-gov-east-1', type: 'Anomalous API Access', severity: 'high', sourceIp: '198.245.51.19', targetWorkload: 'fed-identity-svc', trustScore: 14, timestamp: minsAgo(6), country: 'USA' },

  // Additional global events
  { id: 'evt-041', lat: 55.8, lng: 37.6, region: 'eu-east-2', type: 'IAM Misuse', severity: 'critical', sourceIp: '212.156.78.44', targetWorkload: 'ru-mirror-prod', trustScore: 10, timestamp: minsAgo(4), country: 'Russia' },
  { id: 'evt-042', lat: 31.2, lng: 121.5, region: 'cn-east-1', type: 'DDoS Attack', severity: 'high', sourceIp: '39.130.178.66', targetWorkload: 'cn-api-cluster', trustScore: 21, timestamp: minsAgo(15), country: 'China' },
  { id: 'evt-043', lat: -33.9, lng: 151.2, region: 'ap-southeast-2', type: 'Misconfigured S3 Bucket', severity: 'medium', sourceIp: '203.32.126.9', targetWorkload: 's3://au-customers-raw', trustScore: 57, timestamp: minsAgo(34), country: 'Australia' },
  { id: 'evt-044', lat: -37.8, lng: 144.9, region: 'ap-southeast-2', type: 'Privilege Escalation', severity: 'low', sourceIp: '110.175.220.11', targetWorkload: 'au-eks-dev', trustScore: 74, timestamp: minsAgo(53), country: 'Australia' },
  { id: 'evt-045', lat: 51.5, lng: -0.1, region: 'eu-west-2', type: 'Anomalous API Access', severity: 'critical', sourceIp: '146.185.203.53', targetWorkload: 'uk-fintech-api', trustScore: 13, timestamp: minsAgo(3), country: 'UK' },
  { id: 'evt-046', lat: 48.9, lng: 2.3, region: 'eu-west-3', type: 'IAM Misuse', severity: 'high', sourceIp: '195.154.41.33', targetWorkload: 'fr-prod-ecs', trustScore: 29, timestamp: minsAgo(11), country: 'France' },
  { id: 'evt-047', lat: 40.4, lng: -3.7, region: 'eu-south-1', type: 'DDoS Attack', severity: 'medium', sourceIp: '176.31.24.200', targetWorkload: 'es-media-cdn', trustScore: 46, timestamp: minsAgo(37), country: 'Spain' },
  { id: 'evt-048', lat: 28.6, lng: 77.2, region: 'ap-south-2', type: 'Privilege Escalation', severity: 'high', sourceIp: '122.160.115.15', targetWorkload: 'in-govt-portal', trustScore: 24, timestamp: minsAgo(8), country: 'India' },
  { id: 'evt-049', lat: -15.8, lng: -47.9, region: 'sa-east-2', type: 'Misconfigured S3 Bucket', severity: 'medium', sourceIp: '177.67.39.77', targetWorkload: 's3://latam-logs', trustScore: 60, timestamp: minsAgo(26), country: 'Brazil' },
  { id: 'evt-050', lat: 37.6, lng: 126.9, region: 'ap-northeast-2', type: 'Anomalous API Access', severity: 'critical', sourceIp: '211.234.137.12', targetWorkload: 'kr-banking-api', trustScore: 8, timestamp: minsAgo(2), country: 'South Korea' },
];

export const SEVERITY_COLORS: Record<ThreatSeverity, string> = {
  low: '#22c55e',
  medium: '#eab308',
  high: '#ef4444',
  critical: '#a855f7',
};

export const SEVERITY_BG: Record<ThreatSeverity, string> = {
  low: 'rgba(34, 197, 94, 0.15)',
  medium: 'rgba(234, 179, 8, 0.15)',
  high: 'rgba(239, 68, 68, 0.15)',
  critical: 'rgba(168, 85, 247, 0.15)',
};

export const THREAT_TYPE_ICONS: Record<ThreatType, string> = {
  'DDoS Attack': '🌊',
  'IAM Misuse': '🔑',
  'Misconfigured S3 Bucket': '🪣',
  'Privilege Escalation': '⬆️',
  'Anomalous API Access': '🔌',
};

export function generateRandomThreat(): ThreatEvent {
  const types: ThreatType[] = ['DDoS Attack', 'IAM Misuse', 'Misconfigured S3 Bucket', 'Privilege Escalation', 'Anomalous API Access'];
  const severities: ThreatSeverity[] = ['low', 'medium', 'high', 'critical'];
  const regions = [
    { region: 'us-east-1', lat: 38.9 + (Math.random() - 0.5) * 4, lng: -77.0 + (Math.random() - 0.5) * 4, country: 'USA' },
    { region: 'eu-west-1', lat: 53.3 + (Math.random() - 0.5) * 3, lng: -6.2 + (Math.random() - 0.5) * 3, country: 'Ireland' },
    { region: 'ap-southeast-1', lat: 1.35 + (Math.random() - 0.5) * 2, lng: 103.8 + (Math.random() - 0.5) * 2, country: 'Singapore' },
    { region: 'ap-northeast-1', lat: 35.7 + (Math.random() - 0.5) * 3, lng: 139.7 + (Math.random() - 0.5) * 3, country: 'Japan' },
    { region: 'us-west-2', lat: 45.5 + (Math.random() - 0.5) * 3, lng: -122.6 + (Math.random() - 0.5) * 3, country: 'USA' },
    { region: 'eu-central-1', lat: 50.1 + (Math.random() - 0.5) * 3, lng: 8.7 + (Math.random() - 0.5) * 3, country: 'Germany' },
  ];

  const workloads = [
    'prod-api-gateway', 'eks-cluster-main', 'rds-primary-db',
    'lambda-auth-svc', 's3://prod-data', 'cloudfront-cdn',
    'ecs-payment-svc', 'kinesis-stream', 'sqs-queue-main',
  ];

  const r = regions[Math.floor(Math.random() * regions.length)];
  const severity = severities[Math.floor(Math.random() * severities.length)];

  return {
    id: `evt-live-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    lat: r.lat,
    lng: r.lng,
    region: r.region,
    type: types[Math.floor(Math.random() * types.length)],
    severity,
    sourceIp: randomIp(),
    targetWorkload: workloads[Math.floor(Math.random() * workloads.length)],
    trustScore: severity === 'critical' ? Math.floor(Math.random() * 15) :
               severity === 'high' ? Math.floor(Math.random() * 25) + 10 :
               severity === 'medium' ? Math.floor(Math.random() * 30) + 35 :
               Math.floor(Math.random() * 25) + 65,
    timestamp: new Date(),
    country: r.country,
  };
}
