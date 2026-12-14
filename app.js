// Ngày theo múi giờ địa phương (tránh toISOString() khiến ngày bị lệch ở Việt Nam).
function getLocalDateString(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

// --- 1. KHỞI TẠO BIẾN VÀ LƯU TRỮ LÊN LOCALSTORAGE ---
const STORAGE_KEY_TX = 'finance_buddy_transactions';
const STORAGE_KEY_THEME = 'finance_buddy_theme';
const STORAGE_KEY_CATEGORIES = 'finance_buddy_categories';
const STORAGE_KEY_WORKSPACE = 'finance_buddy_workspace';
const STORAGE_KEY_ACTIVE_PERSON = 'finance_buddy_active_person';
const STORAGE_KEY_PROFILES = 'finance_buddy_profiles';

let currentTheme = localStorage.getItem(STORAGE_KEY_THEME) || 'system';
let chartMode = 'expense'; 
let editMode = 'expense';  
let myChartInstance = null;
let selectedHomeFundId = 'all';

let currentWorkspace = localStorage.getItem(STORAGE_KEY_WORKSPACE) || 'user1';
// Người đang sử dụng được lưu riêng với màn hình đang xem (cá nhân hoặc Quỹ Chung).
let activePerson = localStorage.getItem(STORAGE_KEY_ACTIVE_PERSON) || (currentWorkspace === 'user2' ? 'user2' : 'user1');
if (!['user1', 'user2'].includes(activePerson)) activePerson = 'user1'; 
let userProfiles = JSON.parse(localStorage.getItem(STORAGE_KEY_PROFILES)) || {
    user1: { name: 'Người A', avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Felix&backgroundColor=b6e3f4' },
    user2: { name: 'Người B', avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Aneka&backgroundColor=ffdfbf' },
    shared: { name: 'Quỹ Chung', avatar: 'https://api.dicebear.com/7.x/shapes/svg?seed=Shared&backgroundColor=c0aede' }
};

function saveProfiles() {
    localStorage.setItem(STORAGE_KEY_PROFILES, JSON.stringify(userProfiles));
    updateLayoutProfile();
    window.FinanceCloudSync?.scheduleSync('profiles');
}

// Dữ liệu danh mục mặc định
const defaultCategoriesData = {
    expense: [
        { id: 'food', name: 'Ăn Uống', icon: 'fas fa-hamburger', color: '#f59e0b', bg: '#fef3c7', text: '#d97706' },
        { id: 'transport', name: 'Đi Lại', icon: 'fas fa-car-side', color: '#3b82f6', bg: '#dbeafe', text: '#2563eb' },
        { id: 'shopping', name: 'Mua Sắm', icon: 'fas fa-shopping-bag', color: '#ec4899', bg: '#fce7f3', text: '#db2777' },
        { id: 'entertainment', name: 'Giải Trí', icon: 'fas fa-gamepad', color: '#8b5cf6', bg: '#ede9fe', text: '#7c3aed' },
        { id: 'bills', name: 'Hóa Đơn', icon: 'fas fa-file-invoice-dollar', color: '#ef4444', bg: '#fee2e2', text: '#dc2626' },
        { id: 'health', name: 'Sức Khỏe', icon: 'fas fa-heartbeat', color: '#10b981', bg: '#d1fae5', text: '#059669' },
        { id: 'education', name: 'Học Tập', icon: 'fas fa-book', color: '#6366f1', bg: '#e0e7ff', text: '#4f46e5' },
        { id: 'other_exp', name: 'Khác', icon: 'fas fa-box-open', color: '#64748b', bg: '#f1f5f9', text: '#475569' }
    ],
    income: [
        { id: 'salary', name: 'Lương', icon: 'fas fa-money-bill-wave', color: '#10b981', bg: '#d1fae5', text: '#059669' },
        { id: 'bonus', name: 'Thưởng', icon: 'fas fa-gift', color: '#f59e0b', bg: '#fef3c7', text: '#d97706' },
        { id: 'investment', name: 'Đầu Tư', icon: 'fas fa-chart-line', color: '#3b82f6', bg: '#dbeafe', text: '#2563eb' },
        { id: 'other_inc', name: 'Thu Khác', icon: 'fas fa-wallet', color: '#64748b', bg: '#f1f5f9', text: '#475569' }
    ]
};

// Khởi tạo danh mục từ LocalStorage
function getCategories() {
    const data = localStorage.getItem(STORAGE_KEY_CATEGORIES);
    if (data) return JSON.parse(data);
    localStorage.setItem(STORAGE_KEY_CATEGORIES, JSON.stringify(defaultCategoriesData));
    return defaultCategoriesData;
}
let categoriesData = getCategories();

function saveCategories(data) {
    localStorage.setItem(STORAGE_KEY_CATEGORIES, JSON.stringify(data));
    categoriesData = data;
    window.FinanceCloudSync?.scheduleSync('categories');
}

// Hàm lấy dữ liệu Giao dịch từ LocalStorage
function getTransactions() {
    const data = localStorage.getItem(STORAGE_KEY_TX);
    if (data) return JSON.parse(data);
    
    // Dữ liệu mẫu
    const defaultData = [
        { id: 1, type: 'income', workspace: 'user1', amount: 20000000, account: 'main', category: 'salary', date: getLocalDateString(), tag: 'luong', note: 'Lương tháng' },
        { id: 2, type: 'expense', workspace: 'user1', amount: 65000, account: 'main', category: 'food', date: getLocalDateString(), tag: '', note: 'Phở sáng' }
    ];
    localStorage.setItem(STORAGE_KEY_TX, JSON.stringify(defaultData));
    return defaultData;
}
let dbTransactions = getTransactions();

function saveTransactions(data) {
    localStorage.setItem(STORAGE_KEY_TX, JSON.stringify(data));
    dbTransactions = data;
    window.FinanceCloudSync?.scheduleSync('transactions');
}

// Lọc dữ liệu theo Không gian hiện tại
function getWorkspaceTransactions() {
    return dbTransactions.filter(t => t.workspace === currentWorkspace);
}

// Gán giao dịch cũ chưa có chủ sở hữu một lần, để chúng không bị hiện lẫn ở cả A và B.
function normalizeLegacyTransactions() {
    let changed = false;
    const funds = getFunds();
    dbTransactions = dbTransactions.map(t => {
        if (t.workspace) return t;
        changed = true;
        const fund = funds.find(f => f.id === t.account);
        return { ...t, workspace: fund?.type === 'shared' ? 'shared' : activePerson };
    });
    if (changed) saveTransactions(dbTransactions);
}

// --- QUẢN LÝ QUỸ/TÀI KHOẢN ---
const STORAGE_KEY_FUNDS = 'finance_buddy_funds';
function getFunds() {
    const saved = localStorage.getItem(STORAGE_KEY_FUNDS);
    if (saved) { try { return JSON.parse(saved); } catch (e) {} }
    const defaults = [
        {id:'main', name:'Tài Khoản Chính', type:'personal'},
        {id:'cash', name:'Tiền Mặt', type:'personal'},
        {id:'savings', name:'Quỹ Tiết Kiệm', type:'personal'},
        {id:'shared-main', name:'Quỹ Chung', type:'shared'}
    ];
    localStorage.setItem(STORAGE_KEY_FUNDS, JSON.stringify(defaults));
    return defaults;
}
function saveFunds(funds) { localStorage.setItem(STORAGE_KEY_FUNDS, JSON.stringify(funds)); renderFundOptions(); window.FinanceCloudSync?.scheduleSync('funds'); }
function renderFundOptions() {
    const select = document.getElementById('input-account'); if (!select) return;
    const old = select.value;
    select.innerHTML = getFunds().map(f => `<option value="${escapeHTML(f.id)}">${escapeHTML(f.name)}${f.type === 'shared' ? ' · Quỹ chung' : ''}</option>`).join('');
    if (getFunds().some(f => f.id === old)) select.value = old;
    else select.value = getFunds().find(f => f.type === 'personal')?.id || 'main';
}
function escapeHTML(value) { return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function openFundManager() { renderFundManager(); const m=document.getElementById('fund-manager-modal'); if(m) { m.classList.remove('hidden'); m.classList.add('flex'); } }
function closeFundManager() { const m=document.getElementById('fund-manager-modal'); if(m) { m.classList.add('hidden'); m.classList.remove('flex'); } }
function renderFundManager() {
    const list=document.getElementById('fund-manager-list'); if(!list) return;
    list.innerHTML=getFunds().map(f=>`<div class="flex items-center gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"><div class="flex-1 min-w-0"><div class="font-bold">${escapeHTML(f.name)}</div><div class="text-xs text-slate-500">${f.type==='shared'?'Quỹ chung':'Ví cá nhân'}</div></div><button type="button" onclick="editFund('${escapeHTML(f.id)}')" class="px-3 py-2 rounded-lg text-brand-primary font-bold">Sửa</button><button type="button" onclick="deleteFund('${escapeHTML(f.id)}')" class="px-3 py-2 rounded-lg text-rose-500 font-bold">Xóa</button></div>`).join('');
}
function addFund() {
    const nameEl=document.getElementById('new-fund-name'), typeEl=document.getElementById('new-fund-type');
    const name=nameEl?.value.trim(); if(!name){appToast('Vui lòng nhập tên quỹ.');return;}
    const funds=getFunds(); funds.push({id:'fund_'+Date.now(),name,type:typeEl?.value==='shared'?'shared':'personal'}); saveFunds(funds); nameEl.value=''; renderFundManager();
}
function editFund(id) {
    const funds=getFunds(), fund=funds.find(f=>f.id===id); if(!fund)return;
    const name=prompt('Tên quỹ mới:',fund.name); if(name===null)return; if(!name.trim()){appToast('Tên quỹ không được để trống.');return;}
    const type=prompt('Loại quỹ: nhập "personal" cho ví cá nhân hoặc "shared" cho quỹ chung.',fund.type); if(type===null)return;
    const nextType=type.toLowerCase()==='shared'?'shared':'personal';
    if (nextType !== fund.type && dbTransactions.some(t => t.account === id)) { appToast('Quỹ đã có giao dịch nên không thể đổi loại để tránh chuyển nhầm dữ liệu giữa cá nhân và quỹ chung. Bạn vẫn có thể đổi tên quỹ.'); return; }
    fund.name=name.trim(); fund.type=nextType; saveFunds(funds); renderFundManager();
}
function deleteFund(id) {
    const funds=getFunds(), fund=funds.find(f=>f.id===id); if(!fund)return;
    if(dbTransactions.some(t=>t.account===id)){appToast('Quỹ này đang được giao dịch sử dụng. Hãy sửa các giao dịch liên quan trước khi xóa để tránh mất liên kết.', 'warning');return;}
    appConfirm(`Xóa quỹ “${fund.name}”?`, { title: 'Xóa quỹ', confirmText: 'Xóa quỹ', confirmClass: 'bg-rose-600 hover:bg-rose-700' }).then(accepted => {
      if (!accepted) return;
      saveFunds(funds.filter(f=>f.id!==id)); renderFundManager(); appToast('Đã xóa quỹ.', 'success');
    });
}
function saveCurrentProfile() {
    const input=document.getElementById('profile-display-name'); if(!input)return;
    const name=input.value.trim(); if(!name){appToast('Vui lòng nhập tên hiển thị.');return;}
    if(currentWorkspace==='shared'){appToast('Hãy chọn Người A hoặc Người B để chỉnh sửa hồ sơ cá nhân.');return;}
    userProfiles[currentWorkspace].name=name; saveProfiles(); appToast('Đã lưu hồ sơ.');
}
const AVATAR_CHOICES = [
    ['Felix','avataaars'],['Aneka','avataaars'],['Mimi','avataaars'],['Jasper','avataaars'],['Luna','avataaars'],['Oliver','avataaars'],['Sasha','avataaars'],['Nala','avataaars'],['Boo','bottts'],['Pixel','bottts'],['Nova','bottts'],['Comet','bottts'],['Sunny','fun-emoji'],['Happy','fun-emoji'],['Clover','lorelei'],['Robin','lorelei'],['Sky','notionists'],['River','notionists'],['Mint','thumbs'],['Berry','thumbs']
];
function openAvatarPicker(){
    let modal=document.getElementById('avatar-picker-modal'); if(!modal)return;
    const grid=document.getElementById('avatar-picker-grid');
    grid.innerHTML=AVATAR_CHOICES.map(([seed,style])=>{const url=`https://api.dicebear.com/7.x/${style}/svg?seed=${encodeURIComponent(seed)}`;return `<button type="button" onclick="chooseAvatar('${url}')" class="rounded-2xl p-2 border border-slate-200 dark:border-slate-700 hover:border-brand-primary hover:bg-brand-primary/10"><img class="w-14 h-14 rounded-full mx-auto" src="${url}" alt="Avatar ${seed}"><span class="text-xs font-bold block mt-1">${seed}</span></button>`}).join('');
    modal.classList.remove('hidden'); modal.classList.add('flex');
}
function chooseAvatar(url){if(currentWorkspace==='shared'){appToast('Hãy chọn Người A hoặc Người B để đổi ảnh đại diện.');return;}userProfiles[currentWorkspace].avatar=url;saveProfiles();const m=document.getElementById('avatar-picker-modal');if(m){m.classList.add('hidden');m.classList.remove('flex');}}

// --- 2. CÁC HÀM TIỆN ÍCH ---
const formatCurrency = (amount) => new Intl.NumberFormat('vi-VN').format(amount) + 'đ';
const parseCurrency = (str) => Number(str.replace(/[^0-9]/g, ''));
const getCategoryInfo = (catId, type) => categoriesData[type].find(c => c.id === catId);

function formatCurrencyInput(input) {
    let val = input.value.replace(/\D/g, "");
    if(val === "") { input.value = ""; return; }
    input.value = new Intl.NumberFormat('vi-VN').format(val);
}

// --- 3. ĐIỀU KHIỂN GIAO DIỆN CHUNG (THEME & SIDEBAR) ---
function applyTheme() {
    const html = document.documentElement;
    const effectiveTheme = currentTheme === 'system' ? (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : currentTheme;
    const icon = document.getElementById('theme-icon');
    const text = document.getElementById('theme-text');
    const container = document.getElementById('theme-icon-container');
    
    // Icon trong Menu mở rộng từ layout.js
    const menuThemeIcon = document.getElementById('menu-theme-icon'); 
    const menuThemeText = document.getElementById('menu-theme-text'); 
    
    if (effectiveTheme === 'dark') {
        html.classList.add('dark');
        if(icon) {
            icon.className = 'fas fa-moon text-brand-primary text-lg';
            text.textContent = 'Giao diện Tối';
            container.classList.replace('bg-white', 'dark:bg-slate-800');
            container.classList.add('dark:bg-slate-800');
        }
        if (menuThemeIcon) {
            menuThemeIcon.className = 'fas fa-moon text-brand-primary text-2xl';
            if(menuThemeText) menuThemeText.textContent = 'Giao diện Tối';
        }
    } else {
        html.classList.remove('dark');
        if(icon) {
            icon.className = 'fas fa-sun text-amber-500 text-lg';
            text.textContent = 'Giao diện Sáng';
            container.classList.remove('dark:bg-slate-800');
            container.classList.add('bg-white');
        }
        if (menuThemeIcon) {
            menuThemeIcon.className = 'fas fa-sun text-amber-500 text-2xl';
            if(menuThemeText) menuThemeText.textContent = 'Giao diện Sáng';
        }
    }
}

function toggleTheme() {
    const effectiveTheme = currentTheme === 'system' ? (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : currentTheme;
    currentTheme = effectiveTheme === 'dark' ? 'light' : 'dark';
    localStorage.setItem(STORAGE_KEY_THEME, currentTheme);
    applyTheme();
    if (document.getElementById('mainChart')) updateChartData();
}

// --- LOGIC ĐỔI KHÔNG GIAN NGƯỜI DÙNG ---
function setWorkspace(ws) {
    if (!['user1', 'user2', 'shared'].includes(ws)) ws = activePerson;
    currentWorkspace = ws;
    // Chỉ cập nhật người đang sử dụng khi chọn A/B; xem Quỹ Chung không làm đổi chủ giao dịch cá nhân.
    if (ws === 'user1' || ws === 'user2') {
        activePerson = ws;
        localStorage.setItem(STORAGE_KEY_ACTIVE_PERSON, activePerson);
    }
    localStorage.setItem(STORAGE_KEY_WORKSPACE, ws);
    
    const indicator = document.getElementById('workspace-indicator');
    if (indicator) {
        const tabs = ['user1', 'user2'];
        tabs.forEach((tab, index) => {
            const btn = document.getElementById(`tab-ws-${tab}`);
            if (!btn) return;
            if (ws === tab) {
                indicator.style.transform = `translateX(${index * 100}%)`;
                indicator.classList.remove('hidden');
                btn.className = 'flex-1 py-2 text-sm font-bold z-10 transition-colors text-brand-primary';
            } else {
                btn.className = 'flex-1 py-2 text-sm font-bold z-10 transition-colors text-slate-500 dark:text-slate-400';
            }
        });
        if (ws === 'shared') indicator.classList.add('hidden');
    }
    document.querySelectorAll('[data-shared-workspace-button]').forEach(btn => {
        btn.classList.toggle('bg-brand-primary', ws === 'shared');
        btn.classList.toggle('text-white', ws === 'shared');
        btn.classList.toggle('text-brand-primary', ws !== 'shared');
    });

    updateLayoutProfile();
    updateSidebarBalance();
    selectedHomeFundId = 'all';
    renderHomeFundDropdown();
    if (document.getElementById('mainChart')) updateDashboard();
    if (document.getElementById('history-list')) updateAccountsPage();
}

function updateLayoutProfile() {
    const profile = userProfiles[currentWorkspace] || userProfiles[activePerson] || userProfiles.user1;
    const headerProfile = userProfiles[activePerson] || userProfiles.user1;
    document.querySelectorAll('.layout-user-name').forEach(el => el.textContent = headerProfile.name);
    document.querySelectorAll('.layout-user-avatar').forEach(el => { el.src = headerProfile.avatar; el.alt = `Ảnh đại diện ${headerProfile.name}`; });
    const profileNameInput = document.getElementById('profile-display-name');
    if (profileNameInput && currentWorkspace !== 'shared') profileNameInput.value = profile.name;
    
    const t1 = document.getElementById('tab-ws-user1');
    if(t1) t1.textContent = userProfiles.user1.name;
    const t2 = document.getElementById('tab-ws-user2');
    if(t2) t2.textContent = userProfiles.user2.name;
    const sharedLabel = document.getElementById('shared-workspace-label');
    if (sharedLabel) sharedLabel.textContent = userProfiles.shared.name;
}

function updateSidebarBalance() {
    const sidebarBalance = document.getElementById('sidebar-balance');
    if (!sidebarBalance) return;
    
    let totalIn = 0, totalOut = 0;
    getWorkspaceTransactions().forEach(t => {
        if(t.type === 'income') totalIn += t.amount;
        if(t.type === 'expense') totalOut += t.amount;
    });
    sidebarBalance.textContent = formatCurrency(totalIn - totalOut);
}

// Mở Menu Sidebar Mobile (Nếu còn giữ trên Header)
document.addEventListener('DOMContentLoaded', () => {
    const openBtn = document.getElementById('open-sidebar');
    const closeBtn = document.getElementById('close-sidebar');
    const sidebar = document.getElementById('sidebar');
    
    if(openBtn && sidebar) openBtn.addEventListener('click', () => sidebar.classList.remove('hidden'));
    if(closeBtn && sidebar) closeBtn.addEventListener('click', () => sidebar.classList.add('hidden'));
});


// --- 4. LOGIC TRANG CHỦ (INDEX.HTML) ---
function filterDataByDate(dataList, timeFilter) {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    
    return dataList.filter(t => {
        const tDate = new Date(t.date);
        switch(timeFilter) {
            case 'day': return tDate.getTime() === today.getTime();
            case 'week':
                const firstDayOfWeek = new Date(today);
                const day = today.getDay() || 7;
                if (day !== 1) firstDayOfWeek.setHours(-24 * (day - 1));
                return tDate >= firstDayOfWeek;
            case 'month': return tDate.getMonth() === now.getMonth() && tDate.getFullYear() === now.getFullYear();
            case 'year': return tDate.getFullYear() === now.getFullYear();
            case 'all': default: return true;
        }
    });
}

function setChartMode(type) {
    chartMode = type;
    const indicator = document.getElementById('chart-tab-indicator');
    const btnExp = document.getElementById('btn-mode-expense');
    const btnInc = document.getElementById('btn-mode-income');
    
    if (type === 'expense') {
        indicator.style.transform = 'translateX(0)';
        btnExp.className = 'flex-1 sm:flex-none px-6 py-2.5 rounded-lg text-sm font-bold transition-colors z-10 text-brand-expense';
        btnInc.className = 'flex-1 sm:flex-none px-6 py-2.5 rounded-lg text-sm font-bold transition-colors z-10 text-slate-500 dark:text-slate-400';
    } else {
        indicator.style.transform = 'translateX(100%)';
        btnInc.className = 'flex-1 sm:flex-none px-6 py-2.5 rounded-lg text-sm font-bold transition-colors z-10 text-brand-income';
        btnExp.className = 'flex-1 sm:flex-none px-6 py-2.5 rounded-lg text-sm font-bold transition-colors z-10 text-slate-500 dark:text-slate-400';
    }
    updateChartData();
}

function getFilteredHomeTransactions() {
    let list = getWorkspaceTransactions();
    if (selectedHomeFundId !== 'all') list = list.filter(t => t.account === selectedHomeFundId);
    return list;
}

function renderHomeFundDropdown() {
    const allFunds = getFunds();
    const wsFunds = currentWorkspace === 'shared'
        ? allFunds.filter(f => f.type === 'shared')
        : allFunds.filter(f => f.type !== 'shared');
    const funds = wsFunds.length ? wsFunds : allFunds;
    if (selectedHomeFundId !== 'all' && !funds.some(f => f.id === selectedHomeFundId)) {
        selectedHomeFundId = 'all';
    }

    const listEl = document.getElementById('home-fund-dropdown-list');
    if (listEl) {
        const items = [{ id: 'all', name: 'Tất cả các quỹ' }, ...funds];
        listEl.innerHTML = items.map(f => {
            const active = selectedHomeFundId === f.id;
            const safeId = escapeHTML(String(f.id)).replace(/'/g, '&#39;');
            return `<button type="button" onclick="selectHomeFundFilter('${safeId}')" class="w-full px-3.5 py-2.5 text-left text-sm font-bold flex items-center justify-between gap-2 hover:bg-violet-50 dark:hover:bg-slate-700/60 transition-colors ${active ? 'text-brand-primary bg-violet-50/60 dark:bg-slate-700/40' : 'text-slate-700 dark:text-slate-200'}">
                <span class="truncate">${escapeHTML(f.name)}</span>
                ${active ? '<i class="fas fa-check text-brand-primary"></i>' : ''}
            </button>`;
        }).join('');
    }

    const labelEl = document.getElementById('main-balance-label');
    if (labelEl) {
        if (selectedHomeFundId === 'all') {
            labelEl.textContent = 'TỔNG SỐ TIỀN ĐANG CÓ';
        } else {
            const selected = funds.find(f => f.id === selectedHomeFundId);
            labelEl.textContent = selected ? ('SỐ DƯ · ' + selected.name.toUpperCase()) : 'TỔNG SỐ TIỀN ĐANG CÓ';
        }
    }
}

function toggleHomeFundDropdown(event) {
    event?.stopPropagation();
    renderHomeFundDropdown();
    document.getElementById('home-fund-dropdown')?.classList.toggle('hidden');
}

function selectHomeFundFilter(fundId) {
    selectedHomeFundId = fundId;
    document.getElementById('home-fund-dropdown')?.classList.add('hidden');
    renderHomeFundDropdown();
    updateDashboard();
}

document.addEventListener('click', (e) => {
    const dd = document.getElementById('home-fund-dropdown');
    const btn = document.getElementById('btn-fund-filter-toggle');
    if (dd && !dd.classList.contains('hidden') && !dd.contains(e.target) && !btn?.contains(e.target)) {
        dd.classList.add('hidden');
    }
});

function updateDashboard() {
    let totalIn = 0, totalOut = 0;
    getFilteredHomeTransactions().forEach(t => {
        if(t.type === 'income') totalIn += t.amount;
        if(t.type === 'expense') totalOut += t.amount;
    });
    
    const bal = totalIn - totalOut;
    const elMainBal = document.getElementById('main-balance');
    const elTotalInc = document.getElementById('main-total-income');
    const elTotalExp = document.getElementById('main-total-expense');
    
    if(elMainBal) elMainBal.textContent = formatCurrency(bal);
    if(elTotalInc) elTotalInc.textContent = '+' + formatCurrency(totalIn);
    if(elTotalExp) elTotalExp.textContent = '-' + formatCurrency(totalOut);

    updateChartData();
}

function updateChartData() {
    const timeVal = document.getElementById('time-filter').value;
    const filtered = filterDataByDate(getFilteredHomeTransactions(), timeVal);
    const targetData = filtered.filter(t => t.type === chartMode);
    
    const agg = {};
    targetData.forEach(t => {
        if(!agg[t.category]) agg[t.category] = 0;
        agg[t.category] += t.amount;
    });

    const labels = [], data = [], colors = [], breakdownHTML = [];
    const sortedCats = Object.keys(agg).sort((a,b) => agg[b] - agg[a]);
    const totalTargetAmount = targetData.reduce((sum, t) => sum + t.amount, 0);

    sortedCats.forEach(catId => {
        const info = getCategoryInfo(catId, chartMode);
        if(info) {
            labels.push(info.name);
            data.push(agg[catId]);
            colors.push(info.color);

            const pct = ((agg[catId] / totalTargetAmount) * 100).toFixed(1);
            breakdownHTML.push(`
                <div class="flex items-center justify-between p-3 rounded-2xl bg-white dark:bg-slate-800 shadow-sm border border-slate-50 dark:border-slate-700 hover:-translate-y-0.5 transition-transform">
                    <div class="flex items-center space-x-3">
                        <div class="w-10 h-10 rounded-xl flex items-center justify-center text-lg" style="background-color: ${info.bg}; color: ${info.text}">
                            <i class="${info.icon}"></i>
                        </div>
                        <div>
                            <p class="font-bold text-sm text-slate-800 dark:text-slate-200 leading-tight">${info.name}</p>
                            <p class="text-[11px] font-bold text-slate-400 mt-0.5">${pct}%</p>
                        </div>
                    </div>
                    <p class="font-extrabold text-sm ${chartMode === 'expense' ? 'text-slate-800 dark:text-white' : 'text-brand-income'}">${formatCurrency(agg[catId])}</p>
                </div>
            `);
        }
    });

    const listEl = document.getElementById('breakdown-list');
    if(listEl) {
        if(breakdownHTML.length > 0) {
            listEl.innerHTML = breakdownHTML.join('');
        } else {
            listEl.innerHTML = '<div class="text-center p-4 text-slate-400 text-sm font-medium border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl">Không có chi tiết.</div>';
        }
    }
    drawChart(labels, data, colors);
}

function drawChart(labels, data, colors) {
    const canvas = document.getElementById('mainChart');
    if(!canvas) return;
    
    const ctx = canvas.getContext('2d');
    const emptyEl = document.getElementById('chart-empty-state');
    const isDark = document.documentElement.classList.contains('dark');

    if(myChartInstance) myChartInstance.destroy();

    if (data.length === 0) {
        if(emptyEl) emptyEl.classList.remove('hidden');
        return;
    } else {
        if(emptyEl) emptyEl.classList.add('hidden');
    }

    myChartInstance = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: labels,
            datasets: [{
                data: data,
                backgroundColor: colors,
                borderWidth: isDark ? 2 : 0,
                borderColor: isDark ? '#1e293b' : '#fff',
                hoverOffset: 12,
                borderRadius: 5
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '75%',
            plugins: {
                legend: { display: false },
                tooltip: {
                    backgroundColor: isDark ? 'rgba(15, 23, 42, 0.95)' : 'rgba(255, 255, 255, 0.95)',
                    titleColor: isDark ? '#fff' : '#0f172a',
                    bodyColor: isDark ? '#cbd5e1' : '#475569',
                    borderColor: isDark ? '#334155' : '#e2e8f0',
                    borderWidth: 1,
                    titleFont: { family: "'Quicksand', sans-serif", size: 13, weight: 'bold' },
                    bodyFont: { family: "'Quicksand', sans-serif", size: 14, weight: 'bold' },
                    padding: 12,
                    cornerRadius: 12,
                    callbacks: {
                        label: function(context) { return `  ${formatCurrency(context.parsed)}`; }
                    }
                }
            },
            layout: { padding: 15 }
        }
    });
}

// --- 5. LOGIC TRANG NHẬP LIỆU (EDIT.HTML) ---
function setEditType(type) {
    editMode = type;
    const indicator = document.getElementById('type-indicator');
    const btnExp = document.getElementById('edit-tab-expense');
    const btnInc = document.getElementById('edit-tab-income');

    if (!indicator || !btnExp) return;

    if (type === 'expense') {
        indicator.style.transform = 'translateX(0)';
        indicator.className = 'absolute inset-y-1.5 left-1.5 w-[calc(50%-6px)] bg-brand-expense rounded-xl transition-all duration-300 shadow-md';
        btnExp.className = 'flex-1 py-3 text-base font-extrabold z-10 transition-colors text-white';
        btnInc.className = 'flex-1 py-3 text-base font-extrabold z-10 transition-colors text-slate-500 dark:text-slate-400';
    } else {
        indicator.style.transform = 'translateX(100%)';
        indicator.className = 'absolute inset-y-1.5 left-1.5 w-[calc(50%-6px)] bg-brand-income rounded-xl transition-all duration-300 shadow-md';
        btnInc.className = 'flex-1 py-3 text-base font-extrabold z-10 transition-colors text-white';
        btnExp.className = 'flex-1 py-3 text-base font-extrabold z-10 transition-colors text-slate-500 dark:text-slate-400';
    }

    const inputCat = document.getElementById('input-category');
    if(inputCat) inputCat.value = '';
    const errorEl = document.getElementById('category-error');
    if(errorEl) errorEl.classList.add('hidden');
    
    renderEditCategories(type);
}

function renderEditCategories(type) {
    const grid = document.getElementById('category-grid');
    if(!grid) return;
    
    let html = '';
    categoriesData[type].forEach(c => {
        html += `
            <div id="cat-${c.id}" onclick="selectCategory('${c.id}')" class="category-item flex flex-col items-center justify-center p-3 rounded-2xl bg-white dark:bg-slate-800 cursor-pointer shadow-sm">
                <div class="w-12 h-12 rounded-xl flex items-center justify-center text-xl mb-2 transition-transform" style="background-color: ${c.bg}; color: ${c.text}">
                    <i class="${c.icon}"></i>
                </div>
                <span class="text-[11px] font-extrabold text-center text-slate-600 dark:text-slate-300 tracking-wide uppercase">${c.name}</span>
            </div>
        `;
    });
    grid.innerHTML = html;
}

function selectCategory(catId) {
    document.getElementById('input-category').value = catId;
    document.getElementById('category-error').classList.add('hidden');
    
    document.querySelectorAll('.category-item').forEach(el => {
        el.classList.remove('selected');
        el.querySelector('div').classList.remove('scale-110');
    });
    const selected = document.getElementById(`cat-${catId}`);
    if(selected) {
        selected.classList.add('selected');
        selected.querySelector('div').classList.add('scale-110');
    }
}

// --- GOI 5: NHAP NHANH BANG CAU TIENG VIET (xu ly tai thiet bi, khong tu luu) ---
let quickMultiItems = [];

function extractTransactionFromText(raw) {
    const text = (raw || '').trim();
    if (!text) return null;

    const lower = text.toLocaleLowerCase('vi-VN');
    const type = /\b(lương|luong|nhận|nhan|thu nhập|thu nhap|thưởng|thuong|được trả|duoc tra|bán được|ban duoc|hoàn tiền|hoan tien)\b/.test(lower) ? 'income' : 'expense';

    // Tách ngày ra trước để không nhầm ngày/tháng thành số tiền.
    let date = getLocalDateString();
    let amountText = text;
    if (/\bhôm qua\b/.test(lower)) { const d = new Date(); d.setDate(d.getDate()-1); date = getLocalDateString(d); amountText = amountText.replace(/hôm qua/ig, ' '); }
    else if (/\bngày mai\b/.test(lower)) { const d = new Date(); d.setDate(d.getDate()+1); date = getLocalDateString(d); amountText = amountText.replace(/ngày mai/ig, ' '); }
    else if (/\bhôm nay\b/.test(lower)) { date = getLocalDateString(); amountText = amountText.replace(/hôm nay/ig, ' '); }
    const dateMatch = amountText.match(/\b(?:ngày\s*)?(\d{1,2})[\/-](\d{1,2})(?:[\/-](\d{2,4}))?\b/i);
    if (dateMatch) {
        let year = dateMatch[3] ? Number(dateMatch[3]) : new Date().getFullYear();
        if (year < 100) year += 2000;
        const d = new Date(year, Number(dateMatch[2])-1, Number(dateMatch[1]));
        if (d.getFullYear() === year && d.getMonth() === Number(dateMatch[2])-1 && d.getDate() === Number(dateMatch[1])) date = getLocalDateString(d);
        amountText = amountText.replace(dateMatch[0], ' ');
    }

    const moneyMatch = amountText.match(/(\d+(?:[.,]\d+)*)\s*(triệu|trieu|tri[eệ]u|tr|nghìn|nghin|ngàn|ngan|k|đồng|dong|đ)?\b/i);
    if (!moneyMatch) return null;
    const numeric = moneyMatch[1];
    let amount;
    const suffix = (moneyMatch[2] || '').toLocaleLowerCase('vi-VN');
    if (/[.,]/.test(numeric) && numeric.split(/[.,]/).pop().length === 3 && !suffix) amount = Number(numeric.replace(/[.,]/g, ''));
    else amount = Number(numeric.replace(',', '.'));
    if (['triệu','trieu','triệu','tr','triệu','trieu'].includes(suffix) || /tri[eệ]u/.test(suffix)) amount *= 1000000;
    else if (['k','nghìn','nghin','ngàn','ngan'].includes(suffix)) amount *= 1000;
    else if (suffix === 'đồng' || suffix === 'dong' || suffix === 'đ') amount = Number(numeric.replace(/[.,]/g, ''));
    if (!Number.isFinite(amount) || amount <= 0) return null;
    amount = Math.round(amount);

    const hints = type === 'income' ? [
        [['lương','luong','salary'], 'salary'], [['thưởng','thuong','bonus'], 'bonus'], [['đầu tư','dau tu','cổ phiếu','co phieu'], 'investment']
    ] : [
        [['ăn','pho','phở','cơm','com','cà phê','ca phe','cafe','bánh','banh','đồ ăn','do an'], 'food'],
        [['xăng','xang','taxi','xe ôm','xe om','grab','xe bus','xe buýt','đi lại','di lai'], 'transport'],
        [['mua','shopping','quần áo','quan ao','siêu thị','sieu thi'], 'shopping'],
        [['phim','game','giải trí','giai tri','karaoke'], 'entertainment'],
        [['điện','dien','nước','nuoc','internet','wifi','tiền nhà','tien nha','hóa đơn','hoa don'], 'bills'],
        [['thuốc','thuoc','khám','kham','bệnh viện','benh vien'], 'health'],
        [['sách','sach','học','hoc','khóa học','khoa hoc'], 'education']
    ];
    let categoryId = null;
    for (const [words, id] of hints) { if (words.some(word => lower.includes(word))) { categoryId = id; break; } }
    if (!categoryId || !categoriesData[type].some(c => c.id === categoryId)) {
        categoryId = categoriesData[type][0]?.id || null;
    }

    return { type, amount, date, categoryId, note: text };
}

function renderQuickMultiPreview() {
    const preview = document.getElementById('quick-multi-preview');
    if (!preview) return;
    if (!quickMultiItems.length) {
        preview.classList.add('hidden');
        preview.innerHTML = '';
        return;
    }

    const validCount = quickMultiItems.filter(item => item.parsed).length;
    const rowsHtml = quickMultiItems.map((item, idx) => {
        if (!item.parsed) {
            return `<div class="flex items-center justify-between gap-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs">
                <span class="font-bold text-rose-600 dark:text-rose-400">Chưa nhận diện được dòng ${idx + 1}: “${escapeHTML(item.raw)}”</span>
                <button type="button" onclick="removeQuickMultiItem(${idx})" class="text-rose-500 hover:text-rose-700 px-1.5 py-0.5 rounded-lg font-bold" title="Xóa dòng này"><i class="fas fa-times"></i></button>
            </div>`;
        }
        const tx = item.parsed;
        const catName = getCategoryInfo(tx.categoryId, tx.type)?.name || 'Khác';
        const isInc = tx.type === 'income';
        const typeBadge = isInc
            ? '<span class="px-2 py-0.5 rounded-lg bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 font-extrabold text-[11px]">Thu</span>'
            : '<span class="px-2 py-0.5 rounded-lg bg-rose-100 dark:bg-rose-900/50 text-rose-700 dark:text-rose-300 font-extrabold text-[11px]">Chi</span>';
        return `<div class="flex items-center justify-between gap-2 rounded-xl bg-white dark:bg-slate-900 border border-violet-100 dark:border-slate-700 px-3 py-2 text-xs sm:text-sm">
            <div class="min-w-0 flex-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                ${typeBadge}
                <span class="font-bold text-slate-700 dark:text-slate-200">${escapeHTML(catName)}</span>
                <span class="font-extrabold ${isInc ? 'text-emerald-600' : 'text-rose-600'}">${formatCurrency(tx.amount)}</span>
                <span class="text-slate-400 dark:text-slate-500 text-xs">${escapeHTML(tx.date)}</span>
                <span class="text-slate-500 dark:text-slate-400 truncate">${escapeHTML(tx.note)}</span>
            </div>
            <button type="button" onclick="removeQuickMultiItem(${idx})" class="text-slate-400 hover:text-rose-500 px-1.5 py-1 rounded-lg shrink-0" title="Xóa dòng này"><i class="fas fa-trash-alt"></i></button>
        </div>`;
    }).join('');

    const saveBtn = validCount > 0
        ? `<button type="button" onclick="saveQuickMultiTransactions()" class="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold py-2.5 px-4 transition-colors shadow-sm"><i class="fas fa-check mr-1"></i> Lưu tất cả (${validCount} giao dịch)</button>`
        : '';

    preview.innerHTML = `${rowsHtml}${saveBtn ? `<div class="pt-1">${saveBtn}</div>` : ''}`;
    preview.classList.remove('hidden');
}

function removeQuickMultiItem(idx) {
    quickMultiItems.splice(idx, 1);
    renderQuickMultiPreview();
}

function saveQuickMultiTransactions() {
    const validItems = quickMultiItems.map(item => item.parsed).filter(Boolean);
    if (!validItems.length) {
        window.appToast?.('Không có giao dịch hợp lệ để lưu.', 'warning');
        return;
    }

    const selectedFundId = document.getElementById('input-account')?.value || 'main';
    const selectedFund = getFunds().find(f => f.id === selectedFundId);
    const workspace = selectedFund && selectedFund.type === 'shared' ? 'shared' : activePerson;
    const baseId = Date.now();

    const newTxs = validItems.map((tx, idx) => ({
        id: baseId + idx,
        type: tx.type,
        workspace,
        amount: tx.amount,
        account: selectedFundId,
        category: tx.categoryId,
        date: tx.date,
        tag: '',
        note: tx.note
    }));

    dbTransactions.unshift(...newTxs);
    saveTransactions(dbTransactions);
    window.appToast?.(`Đã lưu ${newTxs.length} giao dịch!`, 'success');
    window.location.href = 'index.html';
}

function parseQuickTransaction() {
    const box = document.getElementById('quick-entry-text');
    const raw = (box?.value || '').trim();
    const preview = document.getElementById('quick-multi-preview');
    if (!raw) {
        quickMultiItems = [];
        if (preview) { preview.classList.add('hidden'); preview.innerHTML = ''; }
        window.appToast?.('Hãy nhập câu mô tả giao dịch trước.', 'warning');
        return;
    }

    const parts = raw.split(/(?<!\d),|,(?!\d)/).map(s => s.trim()).filter(Boolean);
    if (parts.length <= 1) {
        quickMultiItems = [];
        if (preview) { preview.classList.add('hidden'); preview.innerHTML = ''; }
        const parsed = extractTransactionFromText(parts[0] || raw);
        if (!parsed) {
            window.appToast?.('Chưa nhận ra số tiền. Ví dụ: “cà phê 35k” hoặc “lương 15 triệu”.', 'warning');
            return;
        }
        const { type, amount, date, categoryId, note } = parsed;
        setEditType(type);
        const amountInput = document.getElementById('input-amount');
        if (amountInput) amountInput.value = new Intl.NumberFormat('vi-VN').format(amount);
        const dateInput = document.getElementById('input-date'); if (dateInput) dateInput.value = date;
        const noteInput = document.getElementById('input-note'); if (noteInput) noteInput.value = note;
        if (categoryId) selectCategory(categoryId);

        window.appToast?.(`Đã điền ${type === 'income' ? 'thu nhập' : 'chi tiêu'} ${formatCurrency(amount)} ngày ${date}. Hãy kiểm tra ví, danh mục và thông tin rồi bấm Hoàn tất lưu.`, 'success', {duration: 6500});
        return;
    }

    quickMultiItems = parts.map(part => ({ raw: part, parsed: extractTransactionFromText(part) }));
    renderQuickMultiPreview();
}

function handleFormSubmit(e) {
    e.preventDefault();
    const amtStr = document.getElementById('input-amount').value;
    const cat = document.getElementById('input-category').value;
    
    if(!cat) {
        document.getElementById('category-error').classList.remove('hidden');
        return;
    }

    const amt = parseCurrency(amtStr);
    if(amt <= 0) return;

    const selectedFundId = document.getElementById('input-account').value;
    const selectedFund = getFunds().find(f => f.id === selectedFundId);
    // Giao dịch cá nhân luôn thuộc người đã chọn gần nhất; không tự rơi về Người A khi đang xem Quỹ Chung.
    const newTx = {
        id: Date.now(),
        type: editMode,
        workspace: selectedFund && selectedFund.type === 'shared' ? 'shared' : activePerson,
        amount: amt,
        account: selectedFundId,
        category: cat,
        date: document.getElementById('input-date').value,
        tag: document.getElementById('input-tag').value,
        note: document.getElementById('input-note').value
    };

    dbTransactions.unshift(newTx); 
    saveTransactions(dbTransactions);
    window.location.href = 'index.html';
}

// --- 6. LOGIC TRANG TÀI KHOẢN (TAI-KHOAN.HTML) ---
let currentHistoryFilter = 'all';
let currentHistorySearch = '';

function setHistoryFilter(type) {
    currentHistoryFilter = type;
    const btnAll = document.getElementById('btn-filter-all');
    const btnInc = document.getElementById('btn-filter-income');
    const btnExp = document.getElementById('btn-filter-expense');
    const defaultClass = "flex-1 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400 hover:opacity-80 transition-colors";
    
    if(btnAll) btnAll.className = defaultClass;
    if(btnInc) btnInc.className = defaultClass;
    if(btnExp) btnExp.className = defaultClass;
    
    if(type === 'all' && btnAll) btnAll.className = "flex-1 py-2 rounded-xl text-xs font-bold bg-brand-primary text-white transition-colors shadow-md";
    if(type === 'income' && btnInc) btnInc.className = "flex-1 py-2 rounded-xl text-xs font-bold bg-brand-income text-white transition-colors shadow-md";
    if(type === 'expense' && btnExp) btnExp.className = "flex-1 py-2 rounded-xl text-xs font-bold bg-brand-expense text-white transition-colors shadow-md";

    renderHistoryList();
}

function filterHistory() {
    const searchInput = document.getElementById('history-search');
    currentHistorySearch = searchInput ? searchInput.value.toLowerCase().trim() : '';
    renderHistoryList();
}

function updateAccountsPage() {
    let tIn = 0, tOutMonth = 0;
    const now = new Date();
    
    getWorkspaceTransactions().forEach(t => {
        if(t.type === 'income') tIn += t.amount;
        else {
            tIn -= t.amount; 
            const d = new Date(t.date);
            if(d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear()){
                tOutMonth += t.amount;
            }
        }
    });
    
    const accAssets = document.getElementById('acc-total-assets');
    const accSpent = document.getElementById('acc-total-spent');
    
    if(accAssets) accAssets.textContent = formatCurrency(tIn);
    if(accSpent) accSpent.textContent = formatCurrency(tOutMonth);

    renderHistoryList();
}

function renderHistoryList() {
    const listEl = document.getElementById('history-list');
    if(!listEl) return;

    let filteredTx = getWorkspaceTransactions().filter(t => {
        let matchType = (currentHistoryFilter === 'all') || (t.type === currentHistoryFilter);
        let matchSearch = true;
        if(currentHistorySearch) {
            const noteMatch = (t.note || '').toLowerCase().includes(currentHistorySearch);
            const tagMatch = (t.tag || '').toLowerCase().includes(currentHistorySearch);
            const catInfo = getCategoryInfo(t.category, t.type);
            const catMatch = catInfo ? catInfo.name.toLowerCase().includes(currentHistorySearch) : false;
            matchSearch = noteMatch || tagMatch || catMatch;
        }
        return matchType && matchSearch;
    });

    if(filteredTx.length === 0) {
        listEl.innerHTML = '<div class="py-12 flex flex-col items-center text-slate-500"><i class="fas fa-search text-4xl mb-3 opacity-30"></i><p class="font-medium">Không tìm thấy giao dịch nào.</p></div>';
        return;
    }

    const grouped = {};
    filteredTx.forEach(t => {
        if(!grouped[t.date]) grouped[t.date] = [];
        grouped[t.date].push(t);
    });

    const sortedDates = Object.keys(grouped).sort((a, b) => new Date(b) - new Date(a));
    let hHTML = '';
    
    sortedDates.forEach(date => {
        const dObj = new Date(date);
        const today = new Date();
        const yesterday = new Date();
        yesterday.setDate(today.getDate() - 1);
        
        let dateStr = dObj.toLocaleDateString('vi-VN');
        if(dObj.toDateString() === today.toDateString()) dateStr = 'Hôm nay, ' + dateStr;
        else if(dObj.toDateString() === yesterday.toDateString()) dateStr = 'Hôm qua, ' + dateStr;

        let dayTotal = 0;
        grouped[date].forEach(t => {
            dayTotal += (t.type === 'income' ? t.amount : -t.amount);
        });
        const dayTotalStr = (dayTotal > 0 ? '+' : '') + formatCurrency(dayTotal);
        const dayTotalClass = dayTotal >= 0 ? 'text-brand-income' : 'text-slate-500 dark:text-slate-400';

        hHTML += `
            <div class="bg-slate-100/50 dark:bg-slate-800/80 px-6 py-2 flex justify-between items-center border-b border-slate-100 dark:border-slate-700/50 backdrop-blur-sm sticky top-0 z-10">
                <span class="text-xs font-extrabold text-slate-500 dark:text-slate-400 uppercase tracking-wider">${dateStr}</span>
                <span class="text-xs font-extrabold ${dayTotalClass}">${dayTotalStr}</span>
            </div>
        `;

        grouped[date].forEach(t => {
            const info = getCategoryInfo(t.category, t.type);
            if(!info) return;
            
            const isExp = t.type === 'expense';
            const sign = isExp ? '-' : '+';
            const amtClass = isExp ? 'text-brand-expense' : 'text-brand-income';
            const accName = (getFunds().find(f => f.id === t.account) || {}).name || ({main:'Tài Khoản Chính', cash:'Tiền Mặt', savings:'Quỹ Tiết Kiệm'}[t.account] || t.account || 'Chưa phân loại');

            hHTML += `
                <div class="flex items-center justify-between px-6 py-4 hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors group bg-white dark:bg-transparent">
                    <div class="flex items-center space-x-4">
                        <div class="w-12 h-12 rounded-2xl flex items-center justify-center text-xl shadow-sm transition-transform group-hover:scale-110 shrink-0" style="background-color: ${info.bg}; color: ${info.text}">
                            <i class="${info.icon}"></i>
                        </div>
                        <div class="min-w-0">
                            <p class="font-extrabold text-slate-800 dark:text-slate-200 text-base truncate">${info.name}</p>
                            <div class="flex items-center mt-0.5 space-x-2 text-[11px] font-medium">
                                ${t.tag ? `<span class="bg-blue-100 text-blue-600 px-2 py-0.5 rounded-md shrink-0">#${t.tag}</span>` : ''}
                                ${t.note ? `<span class="text-slate-400 truncate">${t.note}</span>` : ''}
                            </div>
                        </div>
                    </div>
                    <div class="text-right shrink-0 ml-4">
                        <p class="font-black ${amtClass} text-lg tracking-tight">${sign}${formatCurrency(t.amount)}</p>
                        <p class="text-[10px] font-bold text-slate-400 mt-1 uppercase flex items-center justify-end"><i class="fas fa-wallet mr-1"></i> ${accName}</p>
                    </div>
                </div>
            `;
        });
    });
    
    listEl.innerHTML = hHTML;
}

function toggleHistoryView() {
    const list = document.getElementById('history-list');
    const btn = document.getElementById('btn-view-all-history');
    if (!list) return;
    const expanded = list.dataset.expanded === 'true';
    if (!expanded) {
        list.dataset.expanded = 'true';
        list.style.maxHeight = 'none';
        list.style.overflowY = 'visible';
        if (btn) btn.innerHTML = 'Thu gọn <i class="fas fa-chevron-up text-xs ml-1"></i>';
    } else {
        list.dataset.expanded = 'false';
        list.style.maxHeight = '500px';
        list.style.overflowY = 'auto';
        if (btn) btn.innerHTML = 'Xem tất cả <i class="fas fa-chevron-down text-xs ml-1"></i>';
    }
}

// --- 7. LOGIC THÊM DANH MỤC TÙY CHỌN ---
function openAddCategoryModal() {
    const modal = document.getElementById('add-category-modal');
    if(modal) modal.classList.remove('hidden');
}

function closeAddCategoryModal() {
    const modal = document.getElementById('add-category-modal');
    if(modal) modal.classList.add('hidden');
    document.getElementById('new-cat-name').value = ''; 
}

function selectIconOption(element) {
    document.querySelectorAll('.icon-option').forEach(el => el.classList.remove('selected'));
    element.classList.add('selected');
}

function selectColorOption(element) {
    document.querySelectorAll('.color-option').forEach(el => el.classList.remove('selected'));
    element.classList.add('selected');
}

function saveNewCategory() {
    const name = document.getElementById('new-cat-name').value.trim();
    if(!name) {
        appToast('Vui lòng nhập tên danh mục!');
        return;
    }

    const iconEl = document.querySelector('.icon-option.selected');
    const colorEl = document.querySelector('.color-option.selected');

    const icon = iconEl ? iconEl.dataset.icon : 'fas fa-star';
    let colorData = { color: '#8b5cf6', bg: '#ede9fe', text: '#7c3aed' };
    
    if (colorEl) {
        colorData = JSON.parse(colorEl.dataset.color);
    }

    const newCat = {
        id: 'cat_' + Date.now(),
        name: name,
        icon: icon,
        color: colorData.color,
        bg: colorData.bg,
        text: colorData.text
    };

    categoriesData[editMode].push(newCat);
    saveCategories(categoriesData); 

    closeAddCategoryModal();
    renderEditCategories(editMode);
    selectCategory(newCat.id);
}

// --- 8. LOGIC BẢNG TÍNH NĂNG MỞ RỘNG (BOTTOM SHEET) ---
function openFeatureMenu() {
    const modal = document.getElementById('feature-menu-modal');
    const content = document.getElementById('feature-menu-content');
    if (modal && content) {
        modal.classList.remove('hidden');
        modal.classList.add('flex');
        setTimeout(() => {
            content.classList.remove('translate-y-full');
        }, 10);
    }
}

function closeFeatureMenu() {
    const modal = document.getElementById('feature-menu-modal');
    const content = document.getElementById('feature-menu-content');
    if (modal && content) {
        content.classList.add('translate-y-full');
        setTimeout(() => {
            modal.classList.add('hidden');
            modal.classList.remove('flex');
        }, 300); 
    }
}

// --- GOI 3: NHAC CAC KHOAN DINH KY (khong tu dong tao giao dich) ---
const STORAGE_KEY_REMINDERS = 'finance_buddy_recurring_reminders';
function getRecurringReminders() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY_REMINDERS) || '[]').filter(r => r && r.id); }
    catch (_) { return []; }
}
function saveRecurringReminders(items) {
    localStorage.setItem(STORAGE_KEY_REMINDERS, JSON.stringify(items));
    window.FinanceCloudSync?.scheduleSync('reminders');
    renderRecurringReminders(); updateReminderBadge();
    sendSystemDueNotifications(false);
}
function dateAtLocalMidnight(dateString) {
    const parts = String(dateString || '').split('-').map(Number);
    return parts.length === 3 && parts.every(Number.isFinite) ? new Date(parts[0], parts[1]-1, parts[2]) : new Date();
}
function nextReminderDate(dateString, frequency) {
    const d = dateAtLocalMidnight(dateString);
    if (frequency === 'daily') d.setDate(d.getDate() + 1);
    else if (frequency === 'weekly') d.setDate(d.getDate() + 7);
    else if (frequency === 'monthly') { const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth()+1); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth()+1, 0).getDate())); }
    else if (frequency === 'yearly') { const month = d.getMonth(), day = d.getDate(); d.setFullYear(d.getFullYear()+1); if (d.getMonth() !== month) d.setDate(0); }
    return getLocalDateString(d);
}
function openRemindersModal() {
    const modal = document.getElementById('reminders-modal'); if (!modal) return;
    const date = document.getElementById('reminder-next-date'); if (date && !date.value) date.value = getLocalDateString();
    syncNotificationPermissionUI();
    renderRecurringReminders(); modal.classList.remove('hidden'); modal.classList.add('flex');
}
function closeRemindersModal() { const modal=document.getElementById('reminders-modal'); if(modal){modal.classList.add('hidden');modal.classList.remove('flex');} }
function saveRecurringReminder(event) {
    event.preventDefault();
    const title = document.getElementById('reminder-title').value.trim();
    const amount = Math.round(Number(document.getElementById('reminder-amount').value));
    const nextDate = document.getElementById('reminder-next-date').value;
    if (!title || !Number.isFinite(amount) || amount <= 0 || !nextDate) { appToast('Vui lòng nhập tên, số tiền và ngày nhắc hợp lệ.'); return; }
    const items = getRecurringReminders();
    items.push({ id: 'rem_' + Date.now(), title, amount, type: document.getElementById('reminder-type').value,
      nextDate, frequency: document.getElementById('reminder-frequency').value,
      note: document.getElementById('reminder-note').value.trim(), workspace: currentWorkspace === 'shared' ? 'shared' : activePerson,
      createdAt: getLocalDateString(), active: true });
    saveRecurringReminders(items);
    document.getElementById('reminder-form').reset();
    document.getElementById('reminder-next-date').value = getLocalDateString();
}
function renderRecurringReminders() {
    const list = document.getElementById('reminder-list'); if (!list) return;
    const items = getRecurringReminders().sort((a,b) => String(a.nextDate).localeCompare(String(b.nextDate)));
    if (!items.length) { list.innerHTML = '<p class="text-sm text-slate-500 bg-slate-50 dark:bg-slate-900 rounded-xl p-4">Chưa có khoản nhắc nào. Thêm khoản ở biểu mẫu bên dưới.</p>'; return; }
    const today = getLocalDateString();
    list.innerHTML = items.map(r => {
      const due = r.nextDate <= today;
      const typeLabel = r.type === 'income' ? 'Thu nhập' : 'Chi tiêu';
      const freq = ({daily:'Hàng ngày',monthly:'Hàng tháng',weekly:'Hàng tuần',yearly:'Hàng năm',none:'Không lặp lại'})[r.frequency] || 'Hàng tháng';
      return `<div class="rounded-2xl border ${due ? 'border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20' : 'border-slate-200 dark:border-slate-700'} p-4">
        <div class="flex items-start justify-between gap-3"><div class="min-w-0"><div class="font-extrabold break-words">${escapeHTML(r.title)} ${due ? '<span class="inline-block text-[10px] rounded-full px-2 py-1 bg-amber-200 text-amber-800">Đến hạn</span>' : ''}</div>
        <div class="text-sm text-slate-500 dark:text-slate-400 mt-1">${formatCurrency(Number(r.amount)||0)} · ${typeLabel}</div><div class="text-xs text-slate-500 mt-1">Ngày nhắc: ${escapeHTML(r.nextDate)} · ${freq}</div>${r.note ? `<div class="text-sm mt-2">${escapeHTML(r.note)}</div>` : ''}</div>
        <button type="button" onclick="deleteRecurringReminder('${String(r.id).replace(/'/g, '')}')" aria-label="Xóa khoản nhắc" class="shrink-0 rounded-lg p-2 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/30"><i class="fas fa-trash"></i></button></div>
        ${due ? `<button type="button" onclick="confirmReminderTransaction('${String(r.id).replace(/'/g, '')}')" class="w-full mt-3 rounded-xl bg-brand-primary text-white font-extrabold p-3"><i class="fas fa-check mr-1"></i>Xác nhận và ghi giao dịch</button>` : ''}
      </div>`;
    }).join('');
}
function updateAppBadgeCount(count) {
    if ('setAppBadge' in navigator) {
        if (count > 0) navigator.setAppBadge(count).catch(() => {});
        else navigator.clearAppBadge?.().catch(() => {});
    }
}
function syncNotificationPermissionUI() {
    const textEl = document.getElementById('push-permission-text');
    const btnEl = document.getElementById('btn-enable-push');
    if (!textEl || !btnEl) return;
    if (!('Notification' in window)) {
        textEl.textContent = 'Trình duyệt/chế độ này chưa hỗ trợ thông báo hệ thống (trên iPhone cần Thêm vào Màn hình chính).';
        btnEl.classList.add('hidden');
        return;
    }
    if (Notification.permission === 'granted') {
        textEl.textContent = 'Đã bật thông báo trên thiết bị này.';
        btnEl.classList.add('hidden');
    } else if (Notification.permission === 'denied') {
        textEl.textContent = 'Thông báo đang bị chặn trong cài đặt trình duyệt.';
        btnEl.classList.add('hidden');
    } else {
        textEl.textContent = 'Bật thông báo điện thoại để nhận nhắc nhở và chấm đỏ trên icon app.';
        btnEl.classList.remove('hidden');
    }
}
async function requestSystemNotificationPermission() {
    if (!('Notification' in window)) {
        syncNotificationPermissionUI();
        appToast('Trình duyệt/chế độ này chưa hỗ trợ thông báo hệ thống.', 'warning');
        return;
    }
    const perm = await Notification.requestPermission();
    syncNotificationPermissionUI();
    if (perm === 'granted') {
        sendSystemDueNotifications(true);
        appToast('Đã bật thông báo trên điện thoại!', 'success');
    }
}
function sendSystemDueNotifications(force = false) {
    const today = getLocalDateString();
    const dueItems = getRecurringReminders().filter(r => r.nextDate <= today);
    updateAppBadgeCount(dueItems.length);
    if (dueItems.length === 0 || !('Notification' in window) || Notification.permission !== 'granted') return;

    const notifiedKey = 'finance_buddy_sys_notified_' + today;
    let notifiedIds = [];
    try { notifiedIds = JSON.parse(localStorage.getItem(notifiedKey) || '[]'); } catch (_) { notifiedIds = []; }
    if (!Array.isArray(notifiedIds)) notifiedIds = [];

    const itemsToNotify = force ? dueItems : dueItems.filter(r => !notifiedIds.includes(r.id));
    if (!itemsToNotify.length) return;

    const title = itemsToNotify.length === 1 ? itemsToNotify[0].title : 'Sổ chi tiêu CL · Khoản định kỳ đến hạn';
    const body = itemsToNotify.map(r => `${r.title}: ${formatCurrency(Number(r.amount) || 0)}`).join(' · ');
    const options = {
        body,
        icon: './icon-192.png',
        badge: './icon-192.png',
        tag: 'finance-buddy-due-' + today,
        renotify: true
    };

    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.ready
            .then(reg => reg.showNotification(title, options))
            .catch(() => { try { new Notification(title, options); } catch (_) {} });
    } else {
        try { new Notification(title, options); } catch (_) {}
    }

    const mergedIds = Array.from(new Set([...notifiedIds, ...itemsToNotify.map(r => r.id)]));
    localStorage.setItem(notifiedKey, JSON.stringify(mergedIds));
}
function updateReminderBadge() {
    const today = getLocalDateString(); const count = getRecurringReminders().filter(r => r.nextDate <= today).length;
    updateAppBadgeCount(count);
    const badge = document.getElementById('reminder-due-badge'); if (!badge) return;
    badge.textContent = String(count); badge.classList.toggle('hidden', count === 0); badge.classList.toggle('flex', count > 0);
}
function confirmReminderTransaction(id) {
    const items = getRecurringReminders(); const reminder = items.find(r => r.id === id); if (!reminder) return;
    const dueDate = reminder.nextDate || getLocalDateString();
    const confirmText = `Ghi giao dịch ${reminder.type === 'income' ? 'thu nhập' : 'chi tiêu'} “${reminder.title}” số tiền ${formatCurrency(Number(reminder.amount)||0)} với ngày ${dueDate}?`;
    appConfirm(confirmText, { title: 'Xác nhận ghi giao dịch', confirmText: 'Xác nhận lưu', confirmClass: 'bg-emerald-600 hover:bg-emerald-700' }).then(accepted => { if (!accepted) return;
    const type = reminder.type === 'income' ? 'income' : 'expense';
    const fundList = getFunds();
    let fund = fundList.find(f => f.type === 'shared' && (reminder.workspace === 'shared'));
    if (!fund) fund = fundList.find(f => f.type !== 'shared') || fundList[0];
    const cats = categoriesData[type] || [];
    const defaultCategory = cats[0]?.id || (type === 'income' ? 'other-income' : 'other-expense');
    const transaction = { id: Date.now(), type, workspace: reminder.workspace || activePerson, amount: Number(reminder.amount), account: fund?.id || 'main', category: defaultCategory, date: dueDate, tag: 'định kỳ', note: reminder.title + (reminder.note ? ' - ' + reminder.note : '') };
    dbTransactions.unshift(transaction); saveTransactions(dbTransactions);
    if (reminder.frequency === 'none') saveRecurringReminders(items.filter(r => r.id !== id));
    else { reminder.nextDate = nextReminderDate(dueDate, reminder.frequency); saveRecurringReminders(items); }
    appToast('Đã ghi giao dịch theo xác nhận của bạn.', 'success');
    });
}
function deleteRecurringReminder(id) {
    const item = getRecurringReminders().find(r => r.id === id);
    appConfirm(`Xóa khoản nhắc “${item?.title || ''}”?`, { title: 'Xóa khoản nhắc', confirmText: 'Xóa khoản nhắc', confirmClass: 'bg-rose-600 hover:bg-rose-700' }).then(accepted => {
      if (!accepted) return;
      saveRecurringReminders(getRecurringReminders().filter(r => r.id !== id));
      appToast('Đã xóa khoản nhắc.', 'success');
    });
}

// --- 9. BỘ ĐIỀU PHỐI (ROUTER) KHI TRANG TẢI XONG ---
document.addEventListener('DOMContentLoaded', () => {
    if (!['user1', 'user2', 'shared'].includes(currentWorkspace)) currentWorkspace = activePerson;
    normalizeLegacyTransactions();
    applyTheme();
    if (currentTheme === 'system' && window.matchMedia) window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
    updateLayoutProfile();
    renderFundOptions();
    const profileNameInput = document.getElementById('profile-display-name');
    if (profileNameInput && currentWorkspace !== 'shared') profileNameInput.value = userProfiles[currentWorkspace].name;
    setWorkspace(currentWorkspace); // Gọi setWorkspace tự động render Dashboard & Lịch sử
    
    if (document.getElementById('edit-form')) {
        const dateInput = document.getElementById('input-date');
        if (dateInput && !dateInput.value) dateInput.value = getLocalDateString();
        setEditType('expense');
    }
    const historySearch = document.getElementById('history-search');
    if (historySearch) {
        // Không phục hồi nội dung tìm kiếm từ trình duyệt; luôn bắt đầu trống.
        historySearch.value = '';
        currentHistorySearch = '';
        historySearch.setAttribute('autocomplete', 'off');
        setTimeout(() => { if (document.activeElement !== historySearch) historySearch.blur(); }, 0);
    }
    renderRecurringReminders();
    updateReminderBadge();
    syncNotificationPermissionUI();
    sendSystemDueNotifications(false);
    if (new URLSearchParams(window.location.search).get('openReminders') === '1') openRemindersModal();
    // Nhắc trong ứng dụng khi mở trang chủ; không tự động ghi giao dịch.
    const isHomePage = (window.location.pathname.split('/').pop() || 'index.html') === 'index.html';
    const dueItems = getRecurringReminders().filter(r => r.nextDate <= getLocalDateString());
    const reminderNoticeKey = 'finance_buddy_reminder_notice_' + getLocalDateString();
    if (isHomePage && dueItems.length && localStorage.getItem(reminderNoticeKey) !== 'shown') {
        localStorage.setItem(reminderNoticeKey, 'shown');
        setTimeout(() => appToast(`Bạn có ${dueItems.length} khoản nhắc định kỳ đến hạn.`, 'info', { actionText: 'Xem khoản nhắc', onAction: openRemindersModal, duration: 9000 }), 350);
    }
});