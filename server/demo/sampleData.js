/**
 * Sample data for the public demo. Nothing here is loaded outside DEMO_MODE.
 *
 * People use example.com addresses, IP addresses come from the ranges reserved
 * for documentation (RFC 5737), and every finding's title starts with
 * "[SAMPLE]", the prefix AWS puts on GuardDuty's own sample findings. The
 * inputs are invented; the scores are not: trust scores, anomaly findings and
 * migration averages are computed from these rows by the same code that handles
 * real ones.
 */

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;

function guardDuty({ type, title, description, severity, ip, city, country, lat, lon, protocol, resource = 'Instance' }) {
  const remoteIpDetails = {
    ipAddressV4: ip,
    city: { cityName: city },
    country: { countryName: country },
    geoLocation: { lat, lon },
  };
  return {
    source: 'aws.guardduty',
    'detail-type': 'GuardDuty Finding',
    region: 'ap-south-1',
    detail: {
      type,
      title: `[SAMPLE] ${title}`,
      description,
      severity,
      resource: {
        resourceType: resource,
        ...(resource === 'Instance' ? { instanceDetails: { instanceId: 'i-99999999' } } : {}),
      },
      service: {
        action: protocol
          ? { actionType: 'NETWORK_CONNECTION', networkConnectionAction: { protocol, remoteIpDetails } }
          : { actionType: 'AWS_API_CALL', awsApiCallAction: { remoteIpDetails } },
      },
    },
  };
}

/** A Security Command Center finding inside a Pub/Sub push message. */
function securityCommandCenter(finding) {
  return { message: { data: Buffer.from(JSON.stringify({ ...finding, category: `[SAMPLE] ${finding.category}` })).toString('base64'), messageId: 'sample' } };
}

/** Findings already present when a demo starts, with how long ago each was detected. */
export const HISTORY = [
  {
    ago: 2 * HOUR,
    event: guardDuty({
      type: 'UnauthorizedAccess:EC2/SSHBruteForce', title: 'SSH brute-force attempts against i-99999999',
      description: 'An address is making repeated SSH sign-in attempts against an EC2 instance.',
      severity: 8, ip: '203.0.113.24', city: 'Amsterdam', country: 'Netherlands', lat: 52.37, lon: 4.9, protocol: 'TCP',
    }),
  },
  {
    ago: 9 * HOUR,
    event: guardDuty({
      type: 'Stealth:IAMUser/CloudTrailLoggingDisabled', title: 'CloudTrail logging was disabled',
      description: 'An API call turned off a CloudTrail trail, which would hide later activity.',
      severity: 5, ip: '198.51.100.71', city: 'Singapore', country: 'Singapore', lat: 1.35, lon: 103.82, resource: 'AccessKey',
    }),
  },
  {
    ago: 20 * HOUR,
    event: securityCommandCenter({
      category: 'PUBLIC_BUCKET_ACL', severity: 'HIGH',
      description: 'A Cloud Storage bucket is readable by anyone on the internet.',
      resourceName: '//storage.googleapis.com/sample-reports-bucket',
    }),
  },
  {
    ago: 1.6 * DAY,
    event: guardDuty({
      type: 'Recon:EC2/PortProbeUnprotectedPort', title: 'Unprotected port 9200 is being probed',
      description: 'A port that is open to the internet is being probed by a known scanner.',
      severity: 2, ip: '192.0.2.145', city: 'São Paulo', country: 'Brazil', lat: -23.55, lon: -46.63, protocol: 'TCP',
    }),
  },
  {
    ago: 2.3 * DAY,
    resolved: true,
    event: guardDuty({
      type: 'CryptoCurrency:EC2/BitcoinTool.B', title: 'Instance is contacting a cryptocurrency address',
      description: 'An EC2 instance is querying an address associated with cryptocurrency mining.',
      severity: 8, ip: '203.0.113.90', city: 'Frankfurt', country: 'Germany', lat: 50.11, lon: 8.68, protocol: 'TCP',
    }),
  },
  {
    ago: 3.5 * DAY,
    resolved: true,
    event: guardDuty({
      type: 'UnauthorizedAccess:IAMUser/ConsoleLoginSuccess.B', title: 'Console sign-ins from two countries within an hour',
      description: 'The same user signed in to the console from two distant places at about the same time.',
      severity: 5, ip: '198.51.100.12', city: 'Toronto', country: 'Canada', lat: 43.65, lon: -79.38, resource: 'AccessKey',
    }),
  },
  {
    ago: 4.7 * DAY,
    resolved: true,
    event: securityCommandCenter({
      category: 'OPEN_FIREWALL', severity: 'MEDIUM',
      description: 'A firewall rule allows traffic from any address.',
      resourceName: '//compute.googleapis.com/projects/sample/global/firewalls/allow-all',
    }),
  },
];

/** Findings the visitor can send themselves, one after another. */
export const LIVE_EVENTS = [
  guardDuty({
    type: 'Exfiltration:S3/AnomalousBehavior', title: 'Unusual volume of S3 downloads',
    description: 'An identity read objects from an S3 bucket in a way that is unusual for it.',
    severity: 8, ip: '203.0.113.187', city: 'Warsaw', country: 'Poland', lat: 52.23, lon: 21.01, resource: 'S3Bucket',
  }),
  guardDuty({
    type: 'UnauthorizedAccess:EC2/RDPBruteForce', title: 'RDP brute-force attempts against i-99999999',
    description: 'An address is making repeated Remote Desktop sign-in attempts against an EC2 instance.',
    severity: 5, ip: '192.0.2.61', city: 'Johannesburg', country: 'South Africa', lat: -26.2, lon: 28.05, protocol: 'TCP',
  }),
  securityCommandCenter({
    category: 'MFA_NOT_ENFORCED', severity: 'HIGH',
    description: 'Some users can sign in without a second factor.',
    resourceName: '//cloudresourcemanager.googleapis.com/organizations/sample',
  }),
  guardDuty({
    type: 'Recon:IAMUser/MaliciousIPCaller', title: 'API called from a listed address',
    description: 'An API that lists resources was called from an address on a threat list.',
    severity: 5, ip: '198.51.100.203', city: 'Sydney', country: 'Australia', lat: -33.87, lon: 151.21, resource: 'AccessKey',
  }),
];

/** Signed-in colleagues. `posture` is what a device agent would have reported. */
export const SESSIONS = [
  {
    username: 'asha.sample', role: 'Admin', ip: '10.20.4.11', ageHours: 2, loginHour: 10,
    mfa: 'TOTP', network: 'vpc', reputation: 'clean',
    posture: { edrActive: true, diskEncrypted: true, osPatch: 'current', hostname: 'SAMPLE-LAPTOP-01' },
  },
  {
    username: 'ben.sample', role: 'Analyst', ip: '10.20.4.37', ageHours: 5, loginHour: 11,
    mfa: 'TOTP', network: 'vpn', reputation: 'clean',
    posture: { edrActive: true, diskEncrypted: true, osPatch: '1-behind', hostname: 'SAMPLE-LAPTOP-02' },
  },
  {
    username: 'chen.sample', role: 'Analyst', ip: '198.51.100.44', ageHours: 9, loginHour: 22,
    mfa: 'none', network: 'internet', reputation: 'clean',
    posture: { edrActive: true, diskEncrypted: false, osPatch: 'outdated', hostname: 'SAMPLE-DESKTOP-07' },
  },
  {
    username: 'dana.sample', role: 'Viewer', ip: '203.0.113.150', ageHours: 1, loginHour: 3,
    mfa: 'none', network: 'internet', reputation: 'suspicious', geoVelocity: 2400,
    posture: null,
  },
];

export const POLICIES = [
  {
    name: 'Require MFA for administrators', type: 'identity', enforcementMode: 'enforce', status: 'enabled', ruleCount: 2,
    description: 'Administrator sessions must have completed a second factor.',
  },
  {
    name: 'Compliant devices only', type: 'device', enforcementMode: 'monitor', status: 'enabled', ruleCount: 3,
    description: 'Devices need endpoint protection, disk encryption and recent patches.',
  },
  {
    name: 'Block low-trust access to customer data', type: 'data', enforcementMode: 'enforce', status: 'enabled', ruleCount: 4,
    description: 'Sessions below the minimum trust score cannot read customer records.',
  },
  {
    name: 'Isolate legacy subnet', type: 'network', enforcementMode: 'monitor', status: 'disabled', ruleCount: 1,
    description: 'Stops traffic between the legacy subnet and production.',
  },
];

export const WORKLOADS = [
  { name: 'sample-payments-enclave', type: 'enclave', provider: 'aws' },
  { name: 'sample-ledger-vm', type: 'vm', provider: 'gcp' },
];

export const PQC_SERVICES = [
  {
    name: 'Sample API gateway (TLS)', shortName: 'ML-KEM-768', type: 'kem', nistStatus: 'standardized', deploymentStatus: 'testing',
    migrationProgress: 60, affectedSystems: 12, keySize: '1184 B public key', securityLevel: 3,
    dataSensitivity: 8, retentionYears: 7, quantumTimeline: 10, description: 'Key exchange for public traffic.',
  },
  {
    name: 'Sample code signing', shortName: 'ML-DSA-65', type: 'signature', nistStatus: 'standardized', deploymentStatus: 'planned',
    migrationProgress: 15, affectedSystems: 4, keySize: '1952 B public key', securityLevel: 3,
    dataSensitivity: 6, retentionYears: 10, quantumTimeline: 10, description: 'Signs release builds.',
  },
];

export const CONTROLS = [
  { framework: 'soc2', controlId: 'CC6.1', controlName: 'Logical access controls', category: 'Access', status: 'compliant', score: 92 },
  { framework: 'soc2', controlId: 'CC7.2', controlName: 'Monitoring for anomalies', category: 'Operations', status: 'partial', score: 64 },
  { framework: 'iso27001', controlId: 'A.8.24', controlName: 'Use of cryptography', category: 'Technology', status: 'partial', score: 55 },
  { framework: 'iso27001', controlId: 'A.5.15', controlName: 'Access control', category: 'Organisation', status: 'compliant', score: 88 },
  { framework: 'pci-dss', controlId: '8.4.2', controlName: 'MFA for access to cardholder data', category: 'Authentication', status: 'non-compliant', score: 30 },
].map((c) => ({ ...c, maxScore: 100, evidence: 'Sample assessment, entered for the demo.' }));
