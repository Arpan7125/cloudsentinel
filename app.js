// Post-Quantum Cryptography Migration Dashboard Logic

// --- Mock Data: 12 Services Across 4 Cloud Regions ---
let services = [
  {
    id: "auth-prod",
    name: "auth-prod",
    region: "us-east-1",
    currentAlgo: "RSA-4096",
    targetAlgo: "ML-DSA (Dilithium-3)",
    daysToThreat: 365,
    status: "Testing",
    hybrid: true,
    startCol: 1, // Q3 2026
    endCol: 5    // Q2 2027
  },
  {
    id: "payment-api",
    name: "payment-api",
    region: "us-east-1",
    currentAlgo: "ECDSA-P384",
    targetAlgo: "ML-DSA (Dilithium-3)",
    daysToThreat: 90,
    status: "Planning",
    hybrid: false,
    startCol: 2, // Q4 2026
    endCol: 6    // Q3 2027
  },
  {
    id: "db-pii-vault",
    name: "db-pii-vault",
    region: "us-west-2",
    currentAlgo: "RSA-3072",
    targetAlgo: "ML-KEM (Kyber-768)",
    daysToThreat: 180,
    status: "Testing",
    hybrid: true,
    startCol: 1,
    endCol: 4
  },
  {
    id: "billing-ledger",
    name: "billing-ledger",
    region: "eu-west-1",
    currentAlgo: "ECDSA-P256",
    targetAlgo: "ML-DSA (Dilithium-2)",
    daysToThreat: 730,
    status: "Discovery",
    hybrid: false,
    startCol: 4,
    endCol: 8
  },
  {
    id: "health-records",
    name: "health-records",
    region: "ap-northeast-1",
    currentAlgo: "RSA-4096",
    targetAlgo: "ML-KEM (Kyber-1024)",
    daysToThreat: 30,
    status: "Planning",
    hybrid: true,
    startCol: 2,
    endCol: 7
  },
  {
    id: "iot-telemetry",
    name: "iot-telemetry",
    region: "ap-northeast-1",
    currentAlgo: "ECDH-P256",
    targetAlgo: "ML-KEM (Kyber-512)",
    daysToThreat: 1200,
    status: "Discovery",
    hybrid: false,
    startCol: 5,
    endCol: 9
  },
  {
    id: "partner-sync",
    name: "partner-sync",
    region: "eu-west-1",
    currentAlgo: "RSA-2048",
    targetAlgo: "ML-DSA (Dilithium-2)",
    daysToThreat: 450,
    status: "Testing",
    hybrid: true,
    startCol: 1,
    endCol: 5
  },
  {
    id: "config-deploy",
    name: "config-deploy",
    region: "us-west-2",
    currentAlgo: "RSA-2048",
    targetAlgo: "ML-KEM (Kyber-768)",
    daysToThreat: 1500,
    status: "Sunset",
    hybrid: false,
    startCol: 3,
    endCol: 7
  },
  {
    id: "analytics-stream",
    name: "analytics-stream",
    region: "us-east-1",
    currentAlgo: "ECDH-P384",
    targetAlgo: "ML-KEM (Kyber-768)",
    daysToThreat: 800,
    status: "Deployment",
    hybrid: true,
    startCol: 1,
    endCol: 3
  },
  {
    id: "cdn-assets",
    name: "cdn-assets",
    region: "eu-west-1",
    currentAlgo: "RSA-2048",
    targetAlgo: "ML-KEM (Kyber-512)",
    daysToThreat: 1800,
    status: "Sunset",
    hybrid: false,
    startCol: 2,
    endCol: 5
  },
  {
    id: "audit-compliance",
    name: "audit-compliance",
    region: "us-west-2",
    currentAlgo: "RSA-4096",
    targetAlgo: "ML-KEM (Kyber-1024)",
    daysToThreat: 120,
    status: "Planning",
    hybrid: true,
    startCol: 2,
    endCol: 7
  },
  {
    id: "notifier-svc",
    name: "notifier-svc",
    region: "ap-northeast-1",
    currentAlgo: "ECDSA-P256",
    targetAlgo: "ML-DSA (Dilithium-2)",
    daysToThreat: 2200,
    status: "Sunset",
    hybrid: false,
    startCol: 4,
    endCol: 8
  }
];

// --- Mock Sub-tasks for Phase Checklists ---
let phaseSubtasks = {
  discovery: [
    { id: "disc-1", label: "Scan repositories for cryptographic API calls", done: true },
    { id: "disc-2", label: "Audit TLS termination endpoints for cipher support", done: true },
    { id: "disc-3", label: "Inventory Hardware Security Modules (HSMs) and tokens", done: true },
    { id: "disc-4", label: "Identify third-party APIs using public-key cryptography", done: true }
  ],
  planning: [
    { id: "plan-1", label: "Establish PQC Migration Steering Committee", done: true },
    { id: "plan-2", label: "Formulate cryptographic risk registry and classification", done: true },
    { id: "plan-3", label: "Select target algorithms (ML-KEM, ML-DSA)", done: true },
    { id: "plan-4", label: "Draft agile procurement standards for new systems", done: false }
  ],
  testing: [
    { id: "test-1", label: "Setup staging certificate authority (hybrid RSA+Kyber)", done: true },
    { id: "test-2", label: "Benchmark ML-KEM-768 database handshake latency", done: true },
    { id: "test-3", label: "Validate ML-DSA dual-signature certificate authorities", done: false },
    { id: "test-4", label: "Benchmark hybrid TLS (X25519 + Kyber-768) handshake", done: false }
  ],
  deployment: [
    { id: "dep-1", label: "Deploy hybrid TLS certificates to staging gateways", done: true },
    { id: "dep-2", label: "Update client SDKs for dual-signature validation", done: false },
    { id: "dep-3", label: "Transition edge API routers to hybrid classical-PQC", done: false },
    { id: "dep-4", label: "Provision quantum-resistant keys on core databases", done: false }
  ],
  sunset: [
    { id: "sun-1", label: "Issue deprecation timelines for RSA-2048 keys", done: false },
    { id: "sun-2", label: "Revoke legacy certificates and clean audit logs", done: false },
    { id: "sun-3", label: "Conduct final audit for zero legacy ciphers in prod", done: false },
    { id: "sun-4", label: "Disable RSA/ECC fallback options on gateway routes", done: false }
  ]
};

// --- Mock NIST Control Mapping ---
const nistControls = [
  { code: "SC-13", name: "Cryptographic Protection", phase: "discovery", status: "verified", desc: "Identify and document all uses of cryptography. Map public-key algorithms currently deployed.", evidence: "System inventory log v2.4.1" },
  { code: "CA-2", name: "Security Assessments", phase: "discovery", status: "verified", desc: "Assess systems to determine cryptographic vulnerabilities, specifically targeting quantum decryption timelines.", evidence: "Threat assessment report 2026" },
  { code: "RA-3", name: "Risk Assessment", phase: "planning", status: "verified", desc: "Evaluate the risk of classical cryptographic compromise based on data retention sensitivity.", evidence: "Mosca theorem ledger" },
  { code: "SA-4", name: "Acquisition Policy", phase: "planning", status: "partial", desc: "Include requirements for post-quantum cryptographic capabilities in new information system procurements.", evidence: "Draft procurement policy section 6.2" },
  { code: "PL-2", name: "System Security Plan", phase: "planning", status: "verified", desc: "Update security plan to detail the roadmap and timeline for post-quantum cryptographic migration.", evidence: "PQC roadmap approval letter" },
  { code: "CA-7", name: "Continuous Monitoring", phase: "testing", status: "partial", desc: "Test cryptographic configurations continuously in test environments to evaluate CPU/network load.", evidence: "Staging network logs" },
  { code: "SA-11", name: "Developer Security Testing", phase: "testing", status: "verified", desc: "Verify correctness of post-quantum algorithm implementations in software development libraries.", evidence: "Code sign pipeline validation" },
  { code: "CM-6", name: "Configuration Settings", phase: "testing", status: "pending", desc: "Establish and enforce secure settings for hybrid key exchanges in peripheral endpoints.", evidence: "Awaiting gateway config audit" },
  { code: "SC-12", name: "Cryptographic Key Establishment", phase: "deployment", status: "partial", desc: "Establish and manage cryptographic keys using NIST-approved post-quantum algorithms (ML-KEM/ML-DSA).", evidence: "Hybrid KMS keys generated" },
  { code: "CM-3", name: "Configuration Change Control", phase: "deployment", status: "pending", desc: "Formally track, test, and approve changes migrating production algorithms to hybrid mode.", evidence: "Pending change board review" },
  { code: "IA-5", name: "Authenticator Management", phase: "deployment", status: "pending", desc: "Update system authentication mechanisms (e.g. JWTs, SAML) to support post-quantum signatures.", evidence: "Auth engine branch refactoring" },
  { code: "SC-13 (Legacy)", name: "Cryptographic Protection", phase: "sunset", status: "pending", desc: "Decommission and disable legacy cryptographic algorithms (RSA, ECC) after full migration.", evidence: "Pending Sunset phase start" },
  { code: "CM-8", name: "System Component Inventory", phase: "sunset", status: "pending", desc: "Decommission obsolete server components and verify quantum-resistant compliance in target catalog.", evidence: "Asset db validation checklist" }
];

// --- Application State ---
let selectedRegion = "all";
let selectedStatus = "all";
let selectedHybrid = "all";
let searchQuery = "";
let selectedServiceId = null;
let currentSortColumn = "name";
let currentSortOrder = "asc"; // 'asc' or 'desc'

// --- DOM References ---
const pbDiscovery = document.getElementById("pb-discovery");
const pbPlanning = document.getElementById("pb-planning");
const pbTesting = document.getElementById("pb-testing");
const pbDeployment = document.getElementById("pb-deployment");
const pbSunset = document.getElementById("pb-sunset");

const pctDiscovery = document.getElementById("pct-discovery");
const pctPlanning = document.getElementById("pct-planning");
const pctTesting = document.getElementById("pct-testing");
const pctDeployment = document.getElementById("pct-deployment");
const pctSunset = document.getElementById("pct-sunset");

const listDiscovery = document.getElementById("list-discovery");
const listPlanning = document.getElementById("list-planning");
const listTesting = document.getElementById("list-testing");
const listDeployment = document.getElementById("list-deployment");
const listSunset = document.getElementById("list-sunset");

const globalPercentageText = document.getElementById("global-percentage-text");
const globalRadialFill = document.getElementById("global-radial-fill");
const globalMigratedCount = document.getElementById("global-migrated-count");
const globalNistCount = document.getElementById("global-nist-count");
const statHybridCount = document.getElementById("stat-hybrid-count");
const statRiskWindow = document.getElementById("stat-risk-window");

const inventoryTbody = document.getElementById("inventory-tbody");
const ganttRowsContainer = document.getElementById("gantt-rows-container");
const searchServices = document.getElementById("search-services");
const regionFilterGroup = document.getElementById("region-filter-group");
const statusFilter = document.getElementById("status-filter");
const hybridFilter = document.getElementById("hybrid-filter");
const layoutTabs = document.querySelectorAll(".layout-tab");
const tabContents = document.querySelectorAll(".tab-content");

const nistMatrixGrid = document.getElementById("nist-matrix-grid");

// Calculator inputs
const calcSensitivity = document.getElementById("calc-sensitivity");
const calcRetention = document.getElementById("calc-retention");
const calcMigration = document.getElementById("calc-migration");
const calcThreat = document.getElementById("calc-threat");

const valSensitivity = document.getElementById("val-sensitivity");
const valRetention = document.getElementById("val-retention");
const valMigration = document.getElementById("val-migration");
const valThreat = document.getElementById("val-threat");

const calcResultCard = document.getElementById("calc-result-card");
const calcRiskScore = document.getElementById("calc-risk-score");
const calcUrgency = document.getElementById("calc-urgency");
const calcGapInfo = document.getElementById("calc-gap-info");
const calcGuideline = document.getElementById("calc-guideline");

// Simulator inputs
const simulatorServiceSelect = document.getElementById("simulator-service-select");
const btnRunSimulation = document.getElementById("btn-run-simulation");
const simServerName = document.getElementById("sim-server-name");
const clientStatus = document.getElementById("client-status");
const serverStatus = document.getElementById("server-status");
const simPacket = document.getElementById("sim-packet");
const packetIcon = document.getElementById("packet-icon");
const packetText = document.getElementById("packet-text");
const simulatorTerminalLog = document.getElementById("simulator-terminal-log");

const clientNode = document.querySelector(".client-node");
const serverNode = document.querySelector(".server-node");

// Modal Elements
const serviceModal = document.getElementById("service-modal");
const modalClose = document.getElementById("modal-close");
const modalServiceName = document.getElementById("modal-service-name");
const modalRegion = document.getElementById("modal-region");
const modalCurrentAlgo = document.getElementById("modal-current-algo");
const modalTargetAlgo = document.getElementById("modal-target-algo");
const modalStatus = document.getElementById("modal-status");
const modalExposure = document.getElementById("modal-exposure");
const modalHybrid = document.getElementById("modal-hybrid");
const profileName = document.getElementById("profile-name");
const profileKeyExchange = document.getElementById("profile-key-exchange");
const profileSignature = document.getElementById("profile-signature");

// --- Initialize App ---
function init() {
  renderChecklists();
  updateProgressBars();
  renderInventoryTable();
  renderGanttChart();
  renderNistMatrix();
  setupCalculator();
  setupSimulator();
  setupEventListeners();
  
  // Trigger initial icons render
  lucide.createIcons();
}

// --- Event Listeners ---
function setupEventListeners() {
  // Region filter pills
  regionFilterGroup.addEventListener("click", (e) => {
    if (e.target.classList.contains("pill")) {
      regionFilterGroup.querySelectorAll(".pill").forEach(p => p.classList.remove("active"));
      e.target.classList.add("active");
      selectedRegion = e.target.getAttribute("data-region");
      applyFilters();
    }
  });

  // Select filters
  statusFilter.addEventListener("change", (e) => {
    selectedStatus = e.target.value;
    applyFilters();
  });

  hybridFilter.addEventListener("change", (e) => {
    selectedHybrid = e.target.value;
    applyFilters();
  });

  // Search
  searchServices.addEventListener("input", (e) => {
    searchQuery = e.target.value.toLowerCase();
    applyFilters();
  });

  // Table header sorting
  document.querySelectorAll(".crypto-table th.sortable").forEach(th => {
    th.addEventListener("click", () => {
      const sortCol = th.getAttribute("data-sort");
      if (currentSortColumn === sortCol) {
        currentSortOrder = currentSortOrder === "asc" ? "desc" : "asc";
      } else {
        currentSortColumn = sortCol;
        currentSortOrder = "asc";
      }
      
      // Update arrow icons
      document.querySelectorAll(".crypto-table th.sortable").forEach(el => {
        el.querySelector("i").setAttribute("data-lucide", "arrow-up-down");
      });
      th.querySelector("i").setAttribute("data-lucide", currentSortOrder === "asc" ? "arrow-up" : "arrow-down");
      lucide.createIcons();
      
      applyFilters();
    });
  });

  // Tabs for switching layouts
  layoutTabs.forEach(tab => {
    tab.addEventListener("click", () => {
      layoutTabs.forEach(t => t.classList.remove("active"));
      tab.classList.add("active");
      
      const target = tab.getAttribute("data-target");
      tabContents.forEach(content => {
        if (content.id === target) {
          content.classList.add("active");
        } else {
          content.classList.remove("active");
        }
      });
    });
  });

  // Modal Close
  modalClose.addEventListener("click", () => {
    serviceModal.classList.remove("open");
  });

  serviceModal.addEventListener("click", (e) => {
    if (e.target === serviceModal) {
      serviceModal.classList.remove("open");
    }
  });

  // Accordion Expandable toggles
  document.querySelectorAll(".phase-header").forEach(header => {
    header.addEventListener("click", () => {
      const card = header.closest(".phase-card");
      const isActive = card.classList.contains("active");
      
      // Collapse others, expand this one
      document.querySelectorAll(".phase-card").forEach(c => c.classList.remove("active"));
      
      if (!isActive) {
        card.classList.add("active");
      }
    });
  });
}

// --- Filter & Sort Services ---
function applyFilters() {
  renderInventoryTable();
  renderGanttChart();
}

function getFilteredServices() {
  let filtered = services.filter(svc => {
    // Region match
    const matchRegion = selectedRegion === "all" || svc.region === selectedRegion;
    // Status match
    const matchStatus = selectedStatus === "all" || svc.status === selectedStatus;
    // Hybrid match
    let matchHybrid = true;
    if (selectedHybrid === "hybrid") matchHybrid = svc.hybrid;
    else if (selectedHybrid === "classical") matchHybrid = !svc.hybrid;
    
    // Search query match
    const matchSearch = svc.name.toLowerCase().includes(searchQuery) ||
                        svc.currentAlgo.toLowerCase().includes(searchQuery) ||
                        svc.targetAlgo.toLowerCase().includes(searchQuery);
                        
    return matchRegion && matchStatus && matchHybrid && matchSearch;
  });

  // Sort
  filtered.sort((a, b) => {
    let comparison = 0;
    if (currentSortColumn === "name") {
      comparison = a.name.localeCompare(b.name);
    } else if (currentSortColumn === "days") {
      comparison = a.daysToThreat - b.daysToThreat;
    } else if (currentSortColumn === "status") {
      const order = ["Discovery", "Planning", "Testing", "Deployment", "Sunset"];
      comparison = order.indexOf(a.status) - order.indexOf(b.status);
    }
    
    return currentSortOrder === "asc" ? comparison : -comparison;
  });

  return filtered;
}

// --- Checklists & Progress Math ---
function renderChecklists() {
  const renderList = (element, tasks, phaseKey) => {
    element.innerHTML = "";
    tasks.forEach(task => {
      const item = document.createElement("div");
      item.className = "subtask-item";
      item.innerHTML = `
        <input type="checkbox" id="${task.id}" ${task.done ? 'checked' : ''}>
        <label for="${task.id}">${task.label}</label>
      `;
      
      // Handle checkbox change
      item.querySelector("input").addEventListener("change", (e) => {
        task.done = e.target.checked;
        updateProgressBars();
        renderNistMatrix(); // updates compliant ticks
      });
      
      element.appendChild(item);
    });
  };

  renderList(listDiscovery, phaseSubtasks.discovery, "discovery");
  renderList(listPlanning, phaseSubtasks.planning, "planning");
  renderList(listTesting, phaseSubtasks.testing, "testing");
  renderList(listDeployment, phaseSubtasks.deployment, "deployment");
  renderList(listSunset, phaseSubtasks.sunset, "sunset");
}

function updateProgressBars() {
  const getPhaseProgress = (tasks) => {
    const completed = tasks.filter(t => t.done).length;
    return Math.round((completed / tasks.length) * 100);
  };

  const pctD = getPhaseProgress(phaseSubtasks.discovery);
  const pctP = getPhaseProgress(phaseSubtasks.planning);
  const pctT = getPhaseProgress(phaseSubtasks.testing);
  const pctDep = getPhaseProgress(phaseSubtasks.deployment);
  const pctS = getPhaseProgress(phaseSubtasks.sunset);

  // Update progress bars widths
  pbDiscovery.style.width = `${pctD}%`;
  pbPlanning.style.width = `${pctP}%`;
  pbTesting.style.width = `${pctT}%`;
  pbDeployment.style.width = `${pctDep}%`;
  pbSunset.style.width = `${pctS}%`;

  // Update percentages texts
  pctDiscovery.textContent = `${pctD}%`;
  pctPlanning.textContent = `${pctP}%`;
  pctTesting.textContent = `${pctT}%`;
  pctDeployment.textContent = `${pctDep}%`;
  pctSunset.textContent = `${pctS}%`;

  // Calculate global progress
  // Formula: average of the 5 phases
  const globalProgress = Math.round((pctD + pctP + pctT + pctDep + pctS) / 5);
  globalPercentageText.textContent = `${globalProgress}%`;
  
  // Radial Progress Ring updates
  // Circumference of circle with r=50 is 2 * Math.PI * 50 = 314.15
  const offset = 314.15 - (globalProgress / 100) * 314.15;
  globalRadialFill.style.strokeDashoffset = offset;

  // Update overall migrated counts
  const migratedCount = services.filter(s => s.status === "Sunset" || s.status === "Deployment").length;
  globalMigratedCount.textContent = `${migratedCount} / ${services.length}`;

  // Update NIST mapping score (count of verified controls)
  const totalNist = nistControls.length;
  // A control is deemed verified if the phase progress is complete, or if it has 'verified' status, or we can check tasks
  // For high-fidelity logic: a control is verified if the corresponding tasks under its phase are completed
  const verifiedNist = calculateNistVerifiedCount();
  globalNistCount.textContent = `${verifiedNist} / ${totalNist}`;
  
  const complianceScoreBadge = document.getElementById("compliance-score-badge");
  if (complianceScoreBadge) {
    complianceScoreBadge.textContent = `${verifiedNist} / ${totalNist} Controls Verified`;
  }

  // Update Live Stats
  const hybridCount = services.filter(s => s.hybrid).length;
  statHybridCount.textContent = `${hybridCount} / ${services.length}`;

  // Average Exposure calculation (in days)
  const totalDays = services.reduce((acc, curr) => acc + curr.daysToThreat, 0);
  const avgDays = Math.round(totalDays / services.length);
  statRiskWindow.textContent = `${avgDays} Days`;
}

function calculateNistVerifiedCount() {
  let count = 0;
  // Map phase to its sub-tasks. If all sub-tasks of a phase are done, all controls of that phase are verified.
  // Otherwise, it aligns partially. Let's make it look authentic:
  // Control status matches tasks:
  // Discovery: 4 tasks.
  // Planning: 4 tasks.
  // Testing: 4 tasks.
  // Deployment: 4 tasks.
  // Sunset: 4 tasks.
  // If task 1 & 2 of planning are done -> control RA-3 is done.
  // Let's create a realistic task-to-control mapping:
  const isDone = (taskId) => {
    for (const phase in phaseSubtasks) {
      const task = phaseSubtasks[phase].find(t => t.id === taskId);
      if (task) return task.done;
    }
    return false;
  };

  nistControls.forEach(control => {
    if (control.phase === "discovery") {
      control.status = isDone("disc-1") && isDone("disc-2") ? "verified" : "partial";
    } else if (control.phase === "planning") {
      if (control.code === "RA-3") control.status = isDone("plan-2") ? "verified" : "pending";
      else if (control.code === "PL-2") control.status = isDone("plan-1") && isDone("plan-3") ? "verified" : "partial";
      else if (control.code === "SA-4") control.status = isDone("plan-4") ? "verified" : "partial";
    } else if (control.phase === "testing") {
      if (control.code === "CA-7") control.status = isDone("test-1") && isDone("test-4") ? "verified" : "partial";
      else if (control.code === "SA-11") control.status = isDone("test-2") ? "verified" : "partial";
      else if (control.code === "CM-6") control.status = isDone("test-3") ? "verified" : "pending";
    } else if (control.phase === "deployment") {
      if (control.code === "SC-12") control.status = isDone("dep-1") && isDone("dep-4") ? "verified" : "partial";
      else if (control.code === "CM-3") control.status = isDone("dep-3") ? "verified" : "pending";
      else if (control.code === "IA-5") control.status = isDone("dep-2") ? "verified" : "pending";
    } else if (control.phase === "sunset") {
      if (control.code.includes("SC-13")) control.status = isDone("sun-1") && isDone("sun-4") ? "verified" : "pending";
      else if (control.code === "CM-8") control.status = isDone("sun-2") && isDone("sun-3") ? "verified" : "pending";
    }
    
    if (control.status === "verified") count++;
  });
  
  return count;
}

// --- Render Table ---
function renderInventoryTable() {
  const filtered = getFilteredServices();
  inventoryTbody.innerHTML = "";
  
  if (filtered.length === 0) {
    inventoryTbody.innerHTML = `
      <tr>
        <td colspan="8" style="text-align: center; color: var(--text-muted); padding: 30px;">
          No services match the active filters.
        </td>
      </tr>
    `;
    return;
  }

  filtered.forEach(svc => {
    const row = document.createElement("tr");
    row.id = `row-${svc.id}`;
    if (selectedServiceId === svc.id) row.classList.add("selected");
    
    // Risk Level details
    let riskLabel = "Low";
    let riskClass = "low";
    if (svc.daysToThreat <= 90) {
      riskLabel = "Critical";
      riskClass = "critical";
    } else if (svc.daysToThreat <= 365) {
      riskLabel = "High";
      riskClass = "warning";
    } else if (svc.daysToThreat <= 730) {
      riskLabel = "Medium";
      riskClass = "medium";
    }

    // Hybrid Mode markup
    const hybridMarkup = svc.hybrid ? 
      `<div class="hybrid-indicator active"><span class="hybrid-icon-pulse"></span>Hybrid</div>` :
      `<div class="hybrid-indicator inactive">Classical</div>`;

    row.innerHTML = `
      <td class="font-semibold" style="font-family: var(--font-mono);">${svc.name}</td>
      <td><span class="badge badge-region">${svc.region}</span></td>
      <td><span class="badge-current-algo">${svc.currentAlgo}</span></td>
      <td><span class="badge-target-algo">${svc.targetAlgo}</span></td>
      <td>
        <div class="exposure-indicator">
          <span class="exposure-dot ${riskClass}"></span>
          <span>${svc.daysToThreat} Days (${riskLabel})</span>
        </div>
      </td>
      <td>${hybridMarkup}</td>
      <td><span class="badge badge-status ${svc.status.toLowerCase()}">${svc.status}</span></td>
      <td>
        <button class="btn btn-sm" onclick="openServiceDetail('${svc.id}')">
          <i data-lucide="eye" style="width: 12px; height: 12px;"></i> View Profile
        </button>
      </td>
    `;
    
    // Clicking row highlights in Gantt/Simulation selects
    row.addEventListener("click", (e) => {
      if (e.target.tagName !== "BUTTON" && e.target.parentElement.tagName !== "BUTTON") {
        selectService(svc.id);
      }
    });

    inventoryTbody.appendChild(row);
  });
  
  lucide.createIcons();
}

// --- Render Gantt Chart ---
function renderGanttChart() {
  const filtered = getFilteredServices();
  ganttRowsContainer.innerHTML = "";
  
  if (filtered.length === 0) {
    ganttRowsContainer.innerHTML = `
      <div style="text-align: center; color: var(--text-muted); padding: 40px; border-bottom: 1px solid var(--border-glass)">
        No services match the active filters.
      </div>
    `;
    return;
  }

  filtered.forEach(svc => {
    const row = document.createElement("div");
    row.className = `gantt-row`;
    row.id = `gantt-row-${svc.id}`;
    if (selectedServiceId === svc.id) row.classList.add("selected");
    
    // Handle Gantt row selection
    row.addEventListener("click", () => {
      selectService(svc.id);
    });

    const colStart = svc.startCol;
    const colEnd = svc.endCol;
    const isHybridIcon = svc.hybrid ? `<span class="gantt-bar-hybrid-icon" title="Hybrid Classical+PQC Active">H</span>` : '';

    row.innerHTML = `
      <div class="gantt-service-cell">
        <span class="gantt-service-name">${svc.name}</span>
        <div class="gantt-service-info">
          <span>${svc.region}</span>
          <span>•</span>
          <span>${svc.targetAlgo.split(" ")[0]}</span>
        </div>
      </div>
      <div class="gantt-timeline-cell">
        <div class="gantt-bar-wrapper" style="grid-column: ${colStart} / ${colEnd};">
          <div class="gantt-bar ${svc.status.toLowerCase()}">
            <span>${svc.status}</span>
            ${isHybridIcon}
          </div>
        </div>
      </div>
    `;
    
    ganttRowsContainer.appendChild(row);
  });
}

function selectService(serviceId) {
  selectedServiceId = serviceId;
  
  // Highlight in table
  document.querySelectorAll(".crypto-table tbody tr").forEach(row => {
    row.classList.remove("selected");
  });
  const activeTableRow = document.getElementById(`row-${serviceId}`);
  if (activeTableRow) activeTableRow.classList.add("selected");
  
  // Highlight in Gantt
  document.querySelectorAll(".gantt-row").forEach(row => {
    row.classList.remove("selected");
  });
  const activeGanttRow = document.getElementById(`gantt-row-${serviceId}`);
  if (activeGanttRow) activeGanttRow.classList.add("selected");

  // Highlight NIST control mapping (corresponding phase)
  const svc = services.find(s => s.id === serviceId);
  if (svc) {
    highlightNistPhase(svc.status.toLowerCase());
    
    // Select in simulator select box
    simulatorServiceSelect.value = serviceId;
    simServerName.textContent = svc.name;
  }
}

// --- Render NIST Controls Matrix ---
function renderNistMatrix() {
  nistMatrixGrid.innerHTML = "";
  
  nistControls.forEach(control => {
    const rowEl = document.createElement("div");
    rowEl.className = `compliance-row`;
    rowEl.setAttribute("data-control-phase", control.phase);
    rowEl.setAttribute("data-control-code", control.code);
    
    let iconName = "clock";
    let statusClass = "pending";
    let statusText = "Planned";
    
    if (control.status === "verified") {
      iconName = "check-circle-2";
      statusClass = "verified";
      statusText = "Compliant";
    } else if (control.status === "partial") {
      iconName = "alert-circle";
      statusClass = "partial";
      statusText = "In Progress";
    }

    rowEl.innerHTML = `
      <div class="compliance-top">
        <div class="compliance-top-left">
          <span class="compliance-code">${control.code}</span>
          <span class="compliance-name">${control.name}</span>
        </div>
        <span class="compliance-phase-tag">${control.phase}</span>
      </div>
      <p class="compliance-desc">${control.desc}</p>
      <div class="compliance-top">
        <span class="compliance-evidence">Evidence: ${control.evidence}</span>
        <span class="compliance-status ${statusClass}">${statusText}</span>
      </div>
    `;
    
    // Clicking a compliance control highlights it
    rowEl.addEventListener("click", () => {
      document.querySelectorAll(".compliance-row").forEach(r => r.classList.remove("highlighted"));
      rowEl.classList.add("highlighted");
    });

    nistMatrixGrid.appendChild(rowEl);
  });
  
  lucide.createIcons();
}

// Highlight controls for a specific phase (triggered by selecting a service)
function highlightNistPhase(phaseName) {
  document.querySelectorAll(".compliance-row").forEach(row => {
    row.classList.remove("highlighted");
    if (row.getAttribute("data-control-phase") === phaseName) {
      row.classList.add("highlighted");
    }
  });
  
  // Scroll compliance panel to first highlighted item
  const firstHighlighted = document.querySelector(".compliance-row.highlighted");
  if (firstHighlighted) {
    firstHighlighted.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
}

// --- Service Profile Modal ---
window.openServiceDetail = function(serviceId) {
  const svc = services.find(s => s.id === serviceId);
  if (!svc) return;

  modalServiceName.textContent = svc.name;
  modalRegion.textContent = svc.region;
  modalCurrentAlgo.textContent = svc.currentAlgo;
  modalTargetAlgo.textContent = svc.targetAlgo;
  modalStatus.textContent = svc.status;
  modalExposure.textContent = `${svc.daysToThreat} Days remaining`;
  modalHybrid.textContent = svc.hybrid ? "Active (Dual-Signature enabled)" : "Inactive (Classical only)";
  
  // Update Config profile template
  profileName.textContent = svc.name;
  profileKeyExchange.textContent = svc.hybrid ? "enabled" : "disabled";
  profileSignature.textContent = svc.hybrid ? "enabled" : "disabled";
  
  // Change text colors based on status/hybrid
  const profileKeyNode = document.getElementById("profile-key-exchange");
  const profileSigNode = document.getElementById("profile-signature");
  if (svc.hybrid) {
    profileKeyNode.style.color = "var(--color-sunset)";
    profileSigNode.style.color = "var(--color-sunset)";
  } else {
    profileKeyNode.style.color = "var(--color-critical)";
    profileSigNode.style.color = "var(--color-critical)";
  }

  serviceModal.classList.add("open");
};

// --- "Harvest Now, Decrypt Later" Calculator ---
function setupCalculator() {
  const updateCalc = () => {
    const S = parseInt(calcSensitivity.value);
    const Y = parseInt(calcRetention.value);
    const M = parseInt(calcMigration.value);
    const Q = parseInt(calcThreat.value);

    // Display updates
    valSensitivity.textContent = S;
    valRetention.textContent = `${Y} yrs`;
    valMigration.textContent = `${M} yrs`;
    valThreat.textContent = `${Q} yrs`;

    // Mosca's Theorem Math
    const E = Y + M; // Exposure timeline
    const gap = E - Q; // Overlap gap

    let riskScore = 0;
    let urgencyText = "";
    let urgencyClass = "";
    let guidelineText = "";
    let severityClass = "";

    if (gap > 0) {
      // Mosca failure case
      riskScore = Math.min(100, Math.round(50 + (S * 3) + (gap * 3.5)));
      severityClass = riskScore >= 75 ? "risk-critical" : "risk-high";
      urgencyText = gap >= 5 ? "CRITICAL - IMMEDIATE ACTION" : "HIGH URGENCY";
      urgencyClass = gap >= 5 ? "critical" : "high";
      guidelineText = `<strong>Mosca's Theorem Violated!</strong> Data shelf-life outlasts quantum decryption capability by ${gap} years. Prioritize migration under <strong>NIST SC-13</strong>. Implement dual-key certificates immediately.`;
      calcGapInfo.innerHTML = `Security Gap: <span style="color:var(--color-critical); font-weight:700;">${gap} Years (Vulnerable)</span>`;
    } else if (gap === 0) {
      riskScore = Math.round(40 + (S * 3));
      severityClass = "risk-medium";
      urgencyText = "MEDIUM URGENCY";
      urgencyClass = "medium";
      guidelineText = `<strong>Boundary Case:</strong> Transition margin is exactly zero. Migration must complete without delays. Perform active hybrid protocol validation (<strong>NIST CA-7</strong>).`;
      calcGapInfo.innerHTML = `Security Gap: <span style="color:var(--color-planning); font-weight:700;">0 Years (Zero Margin)</span>`;
    } else {
      // Safe case
      const safetyMargin = Math.abs(gap);
      riskScore = Math.max(10, Math.round((S * 2.5) + ((E / Q) * 12)));
      severityClass = riskScore >= 50 ? "risk-medium" : "risk-low";
      urgencyText = riskScore >= 50 ? "MEDIUM WATCH" : "LOW URGENCY";
      urgencyClass = riskScore >= 50 ? "medium" : "low";
      guidelineText = `<strong>Within Safe Margin:</strong> System retains a safety window of ${safetyMargin} years. Continue tracking standard post-quantum algorithmic updates under <strong>NIST PL-2</strong>.`;
      calcGapInfo.innerHTML = `Safety Window: <span style="color:var(--color-sunset); font-weight:700;">${safetyMargin} Years (Safe)</span>`;
    }

    // Update calculator DOM
    calcRiskScore.textContent = riskScore;
    
    // Clean classes
    calcResultCard.className = "calc-results " + severityClass;
    
    calcUrgency.textContent = urgencyText;
    calcUrgency.className = "urgency-badge " + urgencyClass;
    
    calcGuideline.innerHTML = guidelineText;
  };

  calcSensitivity.addEventListener("input", updateCalc);
  calcRetention.addEventListener("input", updateCalc);
  calcMigration.addEventListener("input", updateCalc);
  calcThreat.addEventListener("input", updateCalc);

  // Initial trigger
  updateCalc();
}

// --- Interactive Hybrid TLS Handshake Simulator ---
function setupSimulator() {
  // Populate service select
  simulatorServiceSelect.innerHTML = "";
  services.forEach(svc => {
    const opt = document.createElement("option");
    opt.value = svc.id;
    opt.textContent = `${svc.name} (${svc.hybrid ? 'Hybrid' : 'Classical'})`;
    simulatorServiceSelect.appendChild(opt);
  });

  // Selected service change
  simulatorServiceSelect.addEventListener("change", (e) => {
    const svc = services.find(s => s.id === e.target.value);
    if (svc) {
      simServerName.textContent = svc.name;
      selectService(svc.id);
    }
  });

  // Default initial service selection
  if (services.length > 0) {
    const firstSvc = services[0];
    simServerName.textContent = firstSvc.name;
    simulatorServiceSelect.value = firstSvc.id;
  }

  btnRunSimulation.addEventListener("click", runSimulation);
}

function writeLog(text, type = "system") {
  const line = document.createElement("div");
  line.className = `log-line ${type}`;
  line.innerHTML = text;
  simulatorTerminalLog.appendChild(line);
  simulatorTerminalLog.scrollTop = simulatorTerminalLog.scrollHeight;
}

function runSimulation() {
  const serviceId = simulatorServiceSelect.value;
  const svc = services.find(s => s.id === serviceId);
  if (!svc) return;

  // Disable button during animation
  btnRunSimulation.disabled = true;
  
  // Reset nodes styling & terminal
  simulatorTerminalLog.innerHTML = "";
  clientStatus.textContent = "Negotiating...";
  serverStatus.textContent = "Listening...";
  
  clientNode.className = "sim-host client-node active";
  serverNode.className = "sim-host server-node";
  
  writeLog(`[SYSTEM] Starting handshake negotiation with server endpoint: <strong>${svc.name}</strong>...`, "system");
  
  const pqcGroup = svc.targetAlgo.includes("Kyber") ? svc.targetAlgo.split(" ")[0] : "ML-KEM-768";
  const classicalGroup = svc.currentAlgo.includes("RSA") ? "ECDHE_RSA" : "ECDHE_ECDSA";
  
  // Step 1: Client sends ClientHello
  setTimeout(() => {
    clientStatus.textContent = "ClientHello Sent";
    
    // Packet configuration
    simPacket.style.transform = "translateX(-50%)";
    packetIcon.setAttribute("data-lucide", "key");
    lucide.createIcons();
    
    if (svc.hybrid) {
      packetText.textContent = `ClientHello (X25519 + ${pqcGroup})`;
      writeLog(`[CLIENT] Sent ClientHello proposal with TLS 1.3 dual-key share.`, "client");
      writeLog(`[CLIENT] Keys: Classical (X25519) + Post-Quantum (${pqcGroup})`, "client");
    } else {
      packetText.textContent = `ClientHello (X25519)`;
      writeLog(`[CLIENT] Sent ClientHello proposal with Classical TLS 1.3 keys.`, "client");
      writeLog(`[CLIENT] Keys: Classical X25519 share only.`, "client");
    }
    
    // Trigger CSS packet movement forward
    simPacket.className = "packet flowing-forward";
  }, 500);

  // Step 2: Server receives ClientHello, performs processing
  setTimeout(() => {
    simPacket.className = "packet"; // clear flow class
    serverNode.className = "sim-host server-node active";
    serverStatus.textContent = "Processing Hello...";
    
    writeLog(`[SERVER] Received ClientHello from client gateway.`, "server");
    writeLog(`[SERVER] Cipher selected: TLS_AES_256_GCM_SHA384`, "server");
    
    if (svc.hybrid) {
      serverNode.classList.add("pqc-active");
      writeLog(`[SERVER] Match detected: executing hybrid classical + post-quantum algorithms.`, "server");
      writeLog(`[SERVER] Signature: Presenting dual-key certificate signed with ML-DSA-65.`, "server");
    } else {
      writeLog(`[SERVER] Proceeding with Classical TLS. Post-quantum algorithm is unavailable.`, "server");
      writeLog(`[SERVER] Signature: Presenting traditional certificate signed with legacy algorithm (${svc.currentAlgo}).`, "server");
    }
  }, 1900);

  // Step 3: Server sends ServerHello
  setTimeout(() => {
    serverStatus.textContent = "ServerHello Sent";
    
    packetIcon.setAttribute("data-lucide", "shield-check");
    lucide.createIcons();
    
    if (svc.hybrid) {
      packetText.textContent = `ServerHello + Cert (ML-DSA)`;
      writeLog(`[SERVER] Encapsulated ML-KEM-768 key share. Generating response cipher packet.`, "server");
    } else {
      packetText.textContent = `ServerHello + Cert (RSA/ECC)`;
      writeLog(`[SERVER] Performing classical ECDH negotiation. Generating response.`, "server");
    }
    
    // Trigger CSS packet movement backward
    simPacket.className = "packet flowing-backward";
  }, 3200);

  // Step 4: Client receives ServerHello, performs key derivation
  setTimeout(() => {
    simPacket.className = "packet"; // clear flow class
    clientStatus.textContent = "Deriving Secrets...";
    
    writeLog(`[CLIENT] Received ServerHello and certificate files from server.`, "client");
    
    if (svc.hybrid) {
      writeLog(`[CLIENT] Validating ML-DSA digital signature... <span class="success">PASSED</span>`, "client");
      writeLog(`[CLIENT] Computing Classical ECDH shared secret... Done.`, "client");
      writeLog(`[CLIENT] Decapsulating ${pqcGroup} quantum secret... Done.`, "client");
      writeLog(`[CLIENT] Deriving master session key: S = HKDF(S_classical || S_pqc)`, "client");
    } else {
      writeLog(`[CLIENT] Validating Classical signature... <span class="success">PASSED</span>`, "client");
      writeLog(`[CLIENT] Computing Classical ECDH shared secret... Done.`, "client");
      writeLog(`[CLIENT] Deriving master session key: S = HKDF(S_classical)`, "client");
    }
  }, 4600);

  // Step 5: Finished
  setTimeout(() => {
    clientStatus.textContent = "Secured Session";
    serverStatus.textContent = "Secured Session";
    
    clientNode.className = "sim-host client-node secure";
    serverNode.className = "sim-host server-node secure";
    
    writeLog(`[SYSTEM] Finished establishing secure TLS 1.3 connection.`, "system");
    
    if (svc.hybrid) {
      writeLog(`[SUCCESS] Connection Established in Hybrid Mode! Encrypted traffic is fully protected against future quantum computer retrieval (Store-Now-Decrypt-Later proof).`, "success");
    } else {
      writeLog(`[WARNING] Connection Established in Classical-Only Mode. Traffic is vulnerable to future harvesting and retrospective quantum decryption. Upgrade to ML-KEM/ML-DSA recommended.`, "warning");
    }
    
    // Re-enable button
    btnRunSimulation.disabled = false;
  }, 6000);
}

// Run init
init();
