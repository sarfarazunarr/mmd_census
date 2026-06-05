/* ----------------------------------------------------
   MMD CENSUS - APPLICATION LOGIC (OFFLINE REGISTRY)
   ---------------------------------------------------- */

// --- STATE MANAGEMENT ---
let state = {
  families: []
};

// Temporary member list for the active wizard session
let tempMembers = [];
let currentStep = 1;
let currentSelectedFamilyId = null;

// --- CONFIG & CONSTANTS ---
const STORAGE_KEYS = {
  CENSUS: 'mmd_census_registry'
};

// --- INITIALIZE APP ---
document.addEventListener('DOMContentLoaded', () => {
  initStorage();
  initPWA();
  initEventListeners();
  initNetworkListeners();
  
  // Set default dates in inputs to today
  const today = new Date().toISOString().split('T')[0];
  const dobInput = document.getElementById('mem-dob');
  if (dobInput) dobInput.value = today;

  // Initial calculation and rendering
  updateDashboardMetrics();
  renderFamiliesList();
});

// --- STORAGE IMPLEMENTATION ---
function initStorage() {
  const storedCensus = localStorage.getItem(STORAGE_KEYS.CENSUS);
  if (storedCensus) {
    try {
      state.families = JSON.parse(storedCensus);
    } catch (e) {
      console.error("Failed to parse census data. Initializing empty.", e);
      state.families = [];
    }
  } else {
    state.families = [];
    saveToStorage(STORAGE_KEYS.CENSUS, state.families);
  }
}

function saveToStorage(key, data) {
  localStorage.setItem(key, JSON.stringify(data));
}

// --- DEMOGRAPHIC STATISTICS ---
function updateDashboardMetrics() {
  let totalFamilies = state.families.length;
  // Update DOM element for "No of Families"
  const familiesEl = document.getElementById('metric-total-families');
  if (familiesEl) {
    familiesEl.innerText = totalFamilies;
  }
}

// --- RENDER HOUSEHOLDS LIST ---
function renderFamiliesList(filteredFamilies = null) {
  const listContainer = document.getElementById('families-list-container');
  const familiesToRender = filteredFamilies || state.families;

  // Sort newest first based on ID timestamp
  let sortedFamilies = [...familiesToRender].sort((a, b) => {
    const timeA = parseInt(a.id.split('-')[1]) || 0;
    const timeB = parseInt(b.id.split('-')[1]) || 0;
    return timeB - timeA;
  });

  // Empty State Check
  if (sortedFamilies.length === 0) {
    listContainer.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">🏠</div>
        <h3>No households found</h3>
        <p>${filteredFamilies ? 'No records match your search criteria.' : 'Click the "+" button to register your first family record.'}</p>
      </div>
    `;
    return;
  }

  // Generate cards
  let html = '';
  sortedFamilies.forEach(fam => {
    const totalM = fam.members ? fam.members.length : 0;
    let childM = 0;
    if (fam.members) {
      fam.members.forEach(m => {
        if (m.dob && calculateAge(m.dob) < 18) childM++;
      });
    }

    html += `
      <div class="item-card clickable" onclick="openFamilyDetails('${fam.id}')">
        <div class="item-left-col">
          <div class="item-title">${escapeHTML(fam.headName)}</div>
          <div class="item-subtitle">
            <span class="category-badge badge-census">${escapeHTML(fam.familyCode)}</span>
            <span class="bullet-separator"></span>
            <span>${escapeHTML(fam.address)}</span>
          </div>
        </div>
        <div class="item-right-col">
          <div class="item-amount">${totalM} Mem • ${childM} Child</div>
          <svg class="chevron-icon" xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>
        </div>
      </div>
    `;
  });

  listContainer.innerHTML = html;
}

// --- POPUPS & MODALS CONTROLLER ---
function openModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) {
    modal.classList.add('active');
    document.body.style.overflow = 'hidden'; // Lock background scroll
  }
}

function closeModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) {
    modal.classList.remove('active');
    document.body.style.overflow = 'auto'; // Unlock background scroll
  }
}

// --- UNIQUE FAMILY CODE GENERATION ---
function generateNextFamilyCode() {
  let maxNum = 0;
  state.families.forEach(fam => {
    if (fam.familyCode && fam.familyCode.startsWith('FAM-')) {
      const numPart = fam.familyCode.replace('FAM-', '');
      const parsed = parseInt(numPart, 10);
      if (!isNaN(parsed) && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  });
  const nextNum = maxNum + 1;
  const padded = String(nextNum).padStart(4, '0');
  return `FAM-${padded}`;
}

// --- MULTI-STEP WIZARD NAVIGATION ---
function setWizardStep(stepNum) {
  currentStep = stepNum;
  
  // Hide all panes, show active one
  document.querySelectorAll('.step-pane').forEach((pane, idx) => {
    if (idx + 1 === stepNum) {
      pane.classList.add('active');
    } else {
      pane.classList.remove('active');
    }
  });

  // Update progress bar
  const progressBar = document.getElementById('wizard-progress-bar');
  const fillWidth = ((stepNum - 1) / 2) * 100;
  progressBar.style.width = `${fillWidth}%`;

  // Update node classes
  document.querySelectorAll('.step-node').forEach(node => {
    const nodeStep = parseInt(node.dataset.step);
    if (nodeStep < stepNum) {
      node.className = 'step-node completed';
    } else if (nodeStep === stepNum) {
      node.className = 'step-node active';
    } else {
      node.className = 'step-node';
    }
  });

  // Configure navigation buttons
  const prevBtn = document.getElementById('btn-wizard-prev');
  const nextBtn = document.getElementById('btn-wizard-next');
  const submitBtn = document.getElementById('btn-wizard-submit');

  if (stepNum === 1) {
    prevBtn.style.visibility = 'hidden';
    nextBtn.style.display = 'inline-flex';
    submitBtn.style.display = 'none';
  } else if (stepNum === 2) {
    prevBtn.style.visibility = 'visible';
    nextBtn.style.display = 'inline-flex';
    submitBtn.style.display = 'none';
    
    // Refresh temp members view
    renderTempMembersList();
  } else if (stepNum === 3) {
    prevBtn.style.visibility = 'visible';
    nextBtn.style.display = 'none';
    submitBtn.style.display = 'inline-flex';
    
    // Populate summary screen
    populateWizardSummary();
  }
}

// Render temporary members list inside Step 2
function renderTempMembersList() {
  const container = document.getElementById('temp-members-list');
  const countEl = document.getElementById('temp-members-count');
  
  countEl.innerText = tempMembers.length;

  if (tempMembers.length === 0) {
    container.innerHTML = `
      <div class="no-members-added">
        <p>No members added to this family yet. Use the form below to add members.</p>
      </div>
    `;
    return;
  }

  let html = '';
  tempMembers.forEach((mem, index) => {
    const age = calculateAge(mem.dob);
    html += `
      <div class="temp-member-card">
        <div class="temp-member-info">
          <span class="temp-member-name">${escapeHTML(mem.name)} (${mem.gender})</span>
          <span class="temp-member-meta">Age: ${age} • CNIC: ${mem.cnic ? escapeHTML(mem.cnic) : 'N/A'}</span>
        </div>
        <button type="button" class="btn-remove-temp" onclick="removeTempMember(${index})" title="Remove Member">&times;</button>
      </div>
    `;
  });
  container.innerHTML = html;
}

// Add member to temporary list during registration
function addTempMember() {
  const nameInput = document.getElementById('mem-name');
  const fnameInput = document.getElementById('mem-fname');
  const cnicInput = document.getElementById('mem-cnic');
  const mobileInput = document.getElementById('mem-mobile');
  const genderSelect = document.getElementById('mem-gender');
  const dobInput = document.getElementById('mem-dob');
  const bloodSelect = document.getElementById('mem-blood');
  const eduSelect = document.getElementById('mem-education');
  const profSelect = document.getElementById('mem-professional');
  const maritalSelect = document.getElementById('mem-marital');
  const disabilitySelect = document.getElementById('mem-disability');

  const name = nameInput.value.trim();
  const fname = fnameInput.value.trim();
  const cnic = cnicInput.value.trim();
  const mobile = mobileInput.value.trim();
  const gender = genderSelect.value;
  const dob = dobInput.value;
  const bloodGroup = bloodSelect.value || 'O+';
  const education = eduSelect.value || 'Uneducated';
  const profession = profSelect.value || 'Other';
  const maritalStatus = maritalSelect.value || 'Single';
  const disability = disabilitySelect.value || 'None';

  // Basic Validation
  if (!name || !fname) {
    showToast('Name and Father\'s Name are required for family members.', 'error');
    return;
  }
  if (!gender) {
    showToast('Please select the member\'s gender.', 'error');
    return;
  }
  if (!dob) {
    showToast('Please enter the member\'s date of birth.', 'error');
    return;
  }

  // Regex format checks if entered
  if (cnic && !/^\d{5}-\d{7}-\d{1}$/.test(cnic)) {
    showToast('CNIC format must be XXXXX-XXXXXXX-X', 'error');
    return;
  }
  if (mobile && !/^\d{4}-\d{7}$/.test(mobile)) {
    showToast('Mobile number must be formatted like XXXX-XXXXXXX', 'error');
    return;
  }

  const newMember = {
    id: 'mem-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
    name,
    fatherName: fname,
    cnic,
    mobile,
    gender,
    dob,
    bloodGroup,
    education,
    profession,
    maritalStatus,
    disability
  };

  tempMembers.push(newMember);
  renderTempMembersList();
  showToast(`Added ${name} to list`, 'success');

  // Reset member form fields
  nameInput.value = '';
  fnameInput.value = '';
  cnicInput.value = '';
  mobileInput.value = '';
  genderSelect.selectedIndex = 0;
  dobInput.value = new Date().toISOString().split('T')[0];
  bloodSelect.selectedIndex = 0;
  eduSelect.selectedIndex = 0;
  profSelect.selectedIndex = 0;
  maritalSelect.selectedIndex = 0;
  disabilitySelect.selectedIndex = 0;
}

// Global removal of temporary member
function removeTempMember(index) {
  const removedName = tempMembers[index].name;
  tempMembers.splice(index, 1);
  renderTempMembersList();
  showToast(`Removed ${removedName}`, 'info');
}

// Populate Wizard Step 3 verification screen
function populateWizardSummary() {
  document.getElementById('summary-family-code').innerText = document.getElementById('family-code').value;
  document.getElementById('summary-head-name').innerText = document.getElementById('family-head-name').value.trim();
  document.getElementById('summary-address').innerText = document.getElementById('house-address').value.trim();

  let males = 0;
  let females = 0;
  let children = 0;

  tempMembers.forEach(mem => {
    if (mem.gender === 'Male') males++;
    else if (mem.gender === 'Female') females++;
    
    if (mem.dob && calculateAge(mem.dob) < 18) children++;
  });

  document.getElementById('summary-total-members').innerText = tempMembers.length;
  document.getElementById('summary-male-count').innerText = males;
  document.getElementById('summary-female-count').innerText = females;
  document.getElementById('summary-children-count').innerText = children;

  const previewContainer = document.getElementById('summary-members-preview');
  if (tempMembers.length === 0) {
    previewContainer.innerHTML = '<p class="no-members-added">No family members registered yet.</p>';
    return;
  }

  let html = '';
  tempMembers.forEach(mem => {
    const age = calculateAge(mem.dob);
    html += `
      <div class="summary-member-row">
        <span>${escapeHTML(mem.name)}</span>
        <span>${mem.gender} • Age: ${age} • ${escapeHTML(mem.profession)}</span>
      </div>
    `;
  });
  previewContainer.innerHTML = html;
}

// --- HOUSEHOLD DETAIL VIEW (POPUP VIEW) ---
function openFamilyDetails(familyId) {
  const fam = state.families.find(item => item.id === familyId);
  if (!fam) return;

  currentSelectedFamilyId = familyId;

  // Populate basic text
  document.getElementById('detail-family-code').innerText = fam.familyCode;
  document.getElementById('detail-head-name').innerText = fam.headName;
  document.getElementById('detail-address').innerText = fam.address;

  // Compute stats
  let totalM = fam.members ? fam.members.length : 0;
  let males = 0;
  let females = 0;
  let children = 0;

  if (fam.members) {
    fam.members.forEach(mem => {
      if (mem.gender === 'Male') males++;
      else if (mem.gender === 'Female') females++;
      
      if (mem.dob && calculateAge(mem.dob) < 18) children++;
    });
  }

  document.getElementById('detail-total-members').innerText = totalM;
  document.getElementById('detail-genders-count').innerText = `${males} M / ${females} F`;
  document.getElementById('detail-children-count').innerText = children;
  document.getElementById('detail-members-count-header').innerText = totalM;

  // Render members details list
  const listContainer = document.getElementById('detail-members-list');
  if (!fam.members || fam.members.length === 0) {
    listContainer.innerHTML = '<div class="no-members-added"><p>No members registered in this family.</p></div>';
  } else {
    let html = '';
    fam.members.forEach(mem => {
      const age = calculateAge(mem.dob);
      html += `
        <div class="member-detail-card">
          <div class="member-detail-title">
            <span class="m-det-name">${escapeHTML(mem.name)}</span>
            <span class="m-det-relation">${mem.gender}</span>
          </div>
          <div class="member-detail-grid">
            <div class="m-grid-item">
              <span class="m-grid-lbl">Father's Name</span>
              <span class="m-grid-val">${escapeHTML(mem.fatherName)}</span>
            </div>
            <div class="m-grid-item">
              <span class="m-grid-lbl">CNIC</span>
              <span class="m-grid-val">${mem.cnic ? escapeHTML(mem.cnic) : 'N/A'}</span>
            </div>
            <div class="m-grid-item">
              <span class="m-grid-lbl">Mobile</span>
              <span class="m-grid-val">${mem.mobile ? escapeHTML(mem.mobile) : 'N/A'}</span>
            </div>
            <div class="m-grid-item">
              <span class="m-grid-lbl">Blood Group</span>
              <span class="m-grid-val">${escapeHTML(mem.bloodGroup)}</span>
            </div>
            <div class="m-grid-item">
              <span class="m-grid-lbl">Education</span>
              <span class="m-grid-val">${escapeHTML(mem.education)}</span>
            </div>
            <div class="m-grid-item">
              <span class="m-grid-lbl">Profession</span>
              <span class="m-grid-val">${escapeHTML(mem.profession)}</span>
            </div>
            <div class="m-grid-item">
              <span class="m-grid-lbl">Marital Status</span>
              <span class="m-grid-val">${escapeHTML(mem.maritalStatus)}</span>
            </div>
            <div class="m-grid-item">
              <span class="m-grid-lbl">Date of Birth (Age)</span>
              <span class="m-grid-val">${formatDateString(mem.dob)} (${age} yrs)</span>
            </div>
          </div>
          <div class="m-grid-item" style="grid-column: span 2; margin-top: 0.2rem;">
            <span class="m-grid-lbl">Disability / Health Status</span>
            <span class="m-grid-val" style="color: ${mem.disability !== 'None' ? 'var(--danger-color)' : 'var(--text-secondary)'}">${escapeHTML(mem.disability)}</span>
          </div>
        </div>
      `;
    });
    listContainer.innerHTML = html;
  }

  openModal('modal-family-detail');
}

// --- EVENT LISTENERS ---
function initEventListeners() {
  
  // Tab Switcher Logic
  const tabs = document.querySelectorAll('.tab-button');
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      const targetPane = tab.dataset.target;
      
      // Update Tab Styles
      tabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');

      // Update View Panes
      const panes = document.querySelectorAll('.view-pane');
      panes.forEach(pane => {
        pane.classList.remove('active');
        if (pane.id === targetPane) {
          pane.classList.add('active');
        }
      });
    });
  });

  // Floating Add Button opens Multi-step Form
  document.getElementById('floating-add-btn').addEventListener('click', () => {
    // Reset inputs
    document.getElementById('form-add-family').reset();
    tempMembers = [];
    
    // Auto generate next unique code
    document.getElementById('family-code').value = generateNextFamilyCode();
    
    // Set wizard back to Step 1
    setWizardStep(1);
    openModal('modal-add-family');
  });

  // Universal Modal Dismiss Handlers
  const closeButtons = document.querySelectorAll('[data-close]');
  closeButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      closeModal(btn.dataset.close);
    });
  });

  // Close modals when clicking background overlay
  const overlays = document.querySelectorAll('.modal-overlay');
  overlays.forEach(overlay => {
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        closeModal(overlay.id);
      }
    });
  });

  // Escape key to close modals
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const activeOverlay = document.querySelector('.modal-overlay.active');
      if (activeOverlay) {
        closeModal(activeOverlay.id);
      }
    }
  });

  // Wizard Step Navigation Logic
  document.getElementById('btn-wizard-next').addEventListener('click', () => {
    if (currentStep === 1) {
      // Validate Household Info
      const headName = document.getElementById('family-head-name').value.trim();
      const address = document.getElementById('house-address').value.trim();
      
      if (!headName || !address) {
        showToast('Please enter both Family Head Name and House Address.', 'error');
        return;
      }
      setWizardStep(2);
    } else if (currentStep === 2) {
      if (tempMembers.length === 0) {
        if (!confirm("Proceed without adding any family members? You can add details later.")) {
          return;
        }
      }
      setWizardStep(3);
    }
  });

  document.getElementById('btn-wizard-prev').addEventListener('click', () => {
    if (currentStep > 1) {
      setWizardStep(currentStep - 1);
    }
  });

  // Add temp member to list button
  document.getElementById('btn-add-temp-member').addEventListener('click', addTempMember);

  // Submit complete household record form
  document.getElementById('form-add-family').addEventListener('submit', (e) => {
    e.preventDefault();

    const familyCode = document.getElementById('family-code').value;
    const headName = document.getElementById('family-head-name').value.trim();
    const address = document.getElementById('house-address').value.trim();

    if (!headName || !address || !familyCode) {
      showToast('Mandatory fields missing. Please review Step 1.', 'error');
      setWizardStep(1);
      return;
    }

    // Double check unique family code in state
    const isCodeDuplicate = state.families.some(f => f.familyCode === familyCode);
    const finalCode = isCodeDuplicate ? generateNextFamilyCode() : familyCode;

    const newFamily = {
      id: 'fam-' + Date.now(),
      familyCode: finalCode,
      headName,
      address,
      members: [...tempMembers]
    };

    state.families.push(newFamily);
    saveToStorage(STORAGE_KEYS.CENSUS, state.families);

    updateDashboardMetrics();
    renderFamiliesList();

    closeModal('modal-add-family');
    showToast(`Household registration ${finalCode} saved successfully!`, 'success');
    
    // Reset form
    document.getElementById('form-add-family').reset();
    tempMembers = [];
    currentStep = 1;
  });

  // Delete family record
  document.getElementById('btn-delete-family').addEventListener('click', () => {
    if (!currentSelectedFamilyId) return;

    if (!confirm('Are you sure you want to permanently delete this household record? This cannot be undone.')) {
      return;
    }

    const index = state.families.findIndex(item => item.id === currentSelectedFamilyId);
    if (index === -1) return;

    const code = state.families[index].familyCode;
    state.families.splice(index, 1);
    
    saveToStorage(STORAGE_KEYS.CENSUS, state.families);
    
    updateDashboardMetrics();
    renderFamiliesList();

    closeModal('modal-family-detail');
    showToast(`Successfully deleted household record ${code}`, 'info');
    currentSelectedFamilyId = null;
  });

  // Live Search Filtering
  document.getElementById('search-input').addEventListener('input', (e) => {
    const query = e.target.value.toLowerCase().trim();
    
    if (!query) {
      renderFamiliesList();
      return;
    }

    const filtered = state.families.filter(fam => {
      const headMatch = fam.headName.toLowerCase().includes(query);
      const codeMatch = fam.familyCode.toLowerCase().includes(query);
      const addressMatch = fam.address.toLowerCase().includes(query);
      
      let memberMatch = false;
      if (fam.members) {
        memberMatch = fam.members.some(mem => 
          mem.name.toLowerCase().includes(query) || 
          (mem.cnic && mem.cnic.toLowerCase().includes(query))
        );
      }

      return headMatch || codeMatch || addressMatch || memberMatch;
    });

    renderFamiliesList(filtered);
  });

  // --- DYNAMIC DASH MASKING FOR CNIC & MOBILE ---
  const cnicInput = document.getElementById('mem-cnic');
  if (cnicInput) {
    cnicInput.addEventListener('input', (e) => {
      let val = e.target.value.replace(/\D/g, ''); // Numbers only
      if (val.length > 13) {
        val = val.substring(0, 13);
      }
      let formatted = '';
      if (val.length > 0) {
        formatted = val.substring(0, 5);
        if (val.length > 5) {
          formatted += '-' + val.substring(5, 12);
          if (val.length > 12) {
            formatted += '-' + val.substring(12, 13);
          }
        }
      }
      e.target.value = formatted;
    });
  }

  const mobileInput = document.getElementById('mem-mobile');
  if (mobileInput) {
    mobileInput.addEventListener('input', (e) => {
      let val = e.target.value.replace(/\D/g, ''); // Numbers only
      if (val.length > 11) {
        val = val.substring(0, 11);
      }
      let formatted = '';
      if (val.length > 0) {
        formatted = val.substring(0, 4);
        if (val.length > 4) {
          formatted += '-' + val.substring(4, 11);
        }
      }
      e.target.value = formatted;
    });
  }

  // --- CSV & JSON EXPORT/IMPORT LISTENERS ---
  document.getElementById('btn-export-json').addEventListener('click', exportJSONData);
  document.getElementById('btn-export-csv').addEventListener('click', exportCSVData);
  
  const triggerBtn = document.getElementById('btn-trigger-import');
  const fileInput = document.getElementById('import-file-input');
  
  if (triggerBtn && fileInput) {
    triggerBtn.addEventListener('click', () => {
      fileInput.click();
    });
    fileInput.addEventListener('change', importJSONData);
  }
}

// --- DATA EXPORT UTILITIES ---
function exportJSONData() {
  if (state.families.length === 0) {
    showToast('No household records to export.', 'error');
    return;
  }
  
  const dataStr = JSON.stringify(state.families, null, 2);
  const blob = new Blob([dataStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  
  const dateStamp = new Date().toISOString().split('T')[0];
  const a = document.createElement('a');
  a.href = url;
  a.download = `mmd_census_backup_${dateStamp}.json`;
  
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  
  showToast('JSON backup exported successfully.', 'success');
}

function exportCSVData() {
  if (state.families.length === 0) {
    showToast('No household records to export.', 'error');
    return;
  }

  let csvRows = [
    "Family Code,Family Head Name,House Address,Member Name,Father's Name,CNIC,Mobile Number,Gender,Date of Birth,Age,Blood Group,Education,Profession,Disability,Marital Status"
  ];

  state.families.forEach(fam => {
    if (fam.members && fam.members.length > 0) {
      fam.members.forEach(mem => {
        const age = calculateAge(mem.dob);
        const row = [
          escapeCSV(fam.familyCode),
          escapeCSV(fam.headName),
          escapeCSV(fam.address),
          escapeCSV(mem.name),
          escapeCSV(mem.fatherName),
          escapeCSV(mem.cnic),
          escapeCSV(mem.mobile),
          escapeCSV(mem.gender),
          escapeCSV(mem.dob),
          age,
          escapeCSV(mem.bloodGroup),
          escapeCSV(mem.education),
          escapeCSV(mem.profession),
          escapeCSV(mem.disability),
          escapeCSV(mem.maritalStatus)
        ].join(',');
        csvRows.push(row);
      });
    } else {
      const row = [
        escapeCSV(fam.familyCode),
        escapeCSV(fam.headName),
        escapeCSV(fam.address),
        "", "", "", "", "", "", "", "", "", "", "", ""
      ].join(',');
      csvRows.push(row);
    }
  });

  const csvContent = "\ufeff" + csvRows.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  
  const dateStamp = new Date().toISOString().split('T')[0];
  const a = document.createElement('a');
  a.href = url;
  a.download = `mmd_census_records_${dateStamp}.csv`;
  
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  
  showToast('CSV database exported successfully.', 'success');
}

// --- DATA IMPORT UTILITY ---
function importJSONData(e) {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function(evt) {
    try {
      const imported = JSON.parse(evt.target.result);
      if (!Array.isArray(imported)) {
        showToast('Invalid backup file structure (must be a list).', 'error');
        return;
      }

      let importCount = 0;
      let conflictCount = 0;

      imported.forEach(fam => {
        if (fam.familyCode && fam.headName && fam.address && Array.isArray(fam.members)) {
          const isConflict = state.families.some(f => f.familyCode === fam.familyCode);
          let finalCode = fam.familyCode;
          let finalId = fam.id;

          if (isConflict) {
            finalCode = generateNextFamilyCode();
            finalId = 'fam-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
            conflictCount++;
          }

          const sanitizedFamily = {
            id: finalId,
            familyCode: finalCode,
            headName: fam.headName,
            address: fam.address,
            members: fam.members.map(m => ({
              id: m.id || ('mem-' + Date.now() + '-' + Math.floor(Math.random() * 1000)),
              name: m.name || '',
              fatherName: m.fatherName || '',
              cnic: m.cnic || '',
              mobile: m.mobile || '',
              gender: m.gender || 'Other',
              dob: m.dob || '',
              bloodGroup: m.bloodGroup || 'O+',
              education: m.education || 'Uneducated',
              profession: m.profession || 'Other',
              maritalStatus: m.maritalStatus || 'Single',
              disability: m.disability || 'None'
            }))
          };

          state.families.push(sanitizedFamily);
          importCount++;
        }
      });

      if (importCount > 0) {
        saveToStorage(STORAGE_KEYS.CENSUS, state.families);
        updateDashboardMetrics();
        renderFamiliesList();
        
        let message = `Successfully imported ${importCount} households.`;
        if (conflictCount > 0) {
          message += ` Resolved ${conflictCount} code collisions.`;
        }
        showToast(message, 'success');
      } else {
        showToast('No valid household registry records found in file.', 'error');
      }

    } catch (err) {
      console.error(err);
      showToast('Failed to read backup file. Make sure it is valid JSON.', 'error');
    }
    e.target.value = '';
  };
  reader.readAsText(file);
}

// --- ONLINE/OFFLINE NETWORK HANDLER ---
function initNetworkListeners() {
  const updateBadge = () => {
    const statusBadge = document.getElementById('connection-status');
    const textEl = statusBadge.querySelector('.status-text');

    if (navigator.onLine) {
      statusBadge.className = 'status-badge status-online';
      textEl.innerText = 'Online';
      showToast('You are back online.', 'success');
    } else {
      statusBadge.className = 'status-badge status-offline';
      textEl.innerText = 'Offline';
      showToast('Working offline. All data is saved on this device.', 'info');
    }
  };

  window.addEventListener('online', updateBadge);
  window.addEventListener('offline', updateBadge);

  if (!navigator.onLine) {
    const statusBadge = document.getElementById('connection-status');
    const textEl = statusBadge.querySelector('.status-text');
    statusBadge.className = 'status-badge status-offline';
    textEl.innerText = 'Offline';
  }
}

// --- TOAST NOTIFICATIONS SYSTEM ---
function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  
  let icon = 'ℹ️';
  if (type === 'success') icon = '✅';
  if (type === 'error') icon = '⚠️';

  toast.innerHTML = `<span>${icon}</span> <span>${message}</span>`;
  container.appendChild(toast);

  // Auto clean up toast
  setTimeout(() => {
    toast.style.animation = 'slide-toast 0.3s cubic-bezier(0.16, 1, 0.3, 1) reverse forwards';
    setTimeout(() => {
      toast.remove();
    }, 300);
  }, 3200);
}

// --- PWA CAPABILITIES ---
let deferredInstallPrompt = null;

function initPWA() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js')
        .then((reg) => {
          console.log('[Service Worker] Registered successfully with scope:', reg.scope);
        })
        .catch((err) => {
          console.error('[Service Worker] Registration failed:', err);
        });
    });
  }

  const installBtn = document.getElementById('install-btn');
  
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    installBtn.style.display = 'inline-flex';
  });

  installBtn.addEventListener('click', () => {
    if (!deferredInstallPrompt) return;
    
    deferredInstallPrompt.prompt();
    deferredInstallPrompt.userChoice.then((choiceResult) => {
      if (choiceResult.outcome === 'accepted') {
        console.log('[PWA] User accepted installation prompt');
        showToast('Thank you for installing MMD Census!', 'success');
      } else {
        console.log('[PWA] User dismissed installation prompt');
      }
      deferredInstallPrompt = null;
      installBtn.style.display = 'none';
    });
  });

  window.addEventListener('appinstalled', () => {
    console.log('[PWA] MMD Census was successfully installed');
    installBtn.style.display = 'none';
    showToast('MMD Census installed on home screen!', 'success');
  });
}

// --- HELPERS ---
function calculateAge(dobStr) {
  if (!dobStr) return 0;
  const dob = new Date(dobStr);
  const today = new Date();
  
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) {
    age--;
  }
  return age;
}

function formatDateString(dateStr) {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return dateStr;
  const options = { year: 'numeric', month: 'short', day: 'numeric' };
  return date.toLocaleDateString('en-US', options);
}

function escapeHTML(str) {
  if (!str) return '';
  return str.replace(/[&<>'"]/g, 
    tag => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      "'": '&#39;',
      '"': '&quot;'
    }[tag] || tag)
  );
}

function escapeCSV(val) {
  if (val === undefined || val === null) return '';
  let str = String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    str = '"' + str.replace(/"/g, '""') + '"';
  }
  return str;
}

// Global hooks for dynamic HTML event triggers
window.openFamilyDetails = openFamilyDetails;
window.removeTempMember = removeTempMember;
