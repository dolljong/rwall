// ===================================================================
//  역T형 옹벽 구조검토 - 계산 엔진 (SI 단위: kN, m, MPa, kN/m³)
//  엑셀 '수정' 시트의 수식을 이식. 부재설계는 정합 SI 수식 사용.
// ===================================================================
(function (root) {
  'use strict';

  const RAD = Math.PI / 180;
  const cos = d => Math.cos(d * RAD);
  const sin = d => Math.sin(d * RAD);
  const tan = d => Math.tan(d * RAD);
  const atan = x => Math.atan(x) / RAD;      // returns degrees
  const sqrt = Math.sqrt;
  const GAMMA_W = 10;                         // 물 단위중량 kN/m³ (엑셀: 10)

  // 기본 입력값 (엑셀 '수정' 시트)
  const DEFAULTS = {
    // 프로젝트
    name: '급류부_시점~종점구간',
    // 1.2 재료
    fck: 24, fy: 400, gc: 25,
    // 1.3 지반 (뒷채움)
    gt: 17, gsub: 8, phi: 30, C: 0, alpha: 0, delta: 10,
    // 1.3 지반 (기초)
    qa_in: 250, gt1: 8, gsub1: 9, phi1: 25, C1: 0, m: 0.6,
    // 1.4 지지력계수 (자동조회 가능)
    Nc: 9.9, Nr: 3.3, Nq: 12.6, autoN: true,
    // 1.5 치수/기타
    Ho: 0, Hw: 0, dt: 0.08, dtw: 0.06, Ps: 10, Kh: 0.12, Rd: 0, Rl: 0,
    // 1.6 단면 치수 (엑셀 셀명)
    D66: 0,    // 벽체 배면(앞굽측) 구배 폭
    E66: 0.3,  // 벽체 코어(연직) 두께 t1
    F66: 0.2,  // 벽체 배면(뒷굽측) 구배 폭 a
    B76: 4.7,  // 벽체 높이(앞굽측)
    J76: 4.8,  // 벽체 높이(뒷굽측) = Ha
    C79: 0.7,  // 앞굽 선단부 폭 (앞굽판 총폭 1.0m = C79+D79)
    D79: 0.3,  // 앞굽 헌치부 폭
    F79: 0,    // 벽체~뒷굽 사이 간격
    G79: 2.5,  // 뒷굽 폭 (뒷굽판 총폭 2.5m = F79+G79)
    B84: 0.3,  // 앞굽 헌치 높이
    J84: 0,    // 뒷굽측 상단 여유
    B85: 0,    // 앞굽 중간부 높이
    J85: 0.2,  // 뒷굽 헌치 높이
    B87: 0.5,  // 저판 두께(앞굽측)
    J87: 0.5,  // 저판 두께(뒷굽측)
    J90: 0,    // 활동방지벽(shear key) 높이
    E93: 0,    // 활동방지벽 위치 Lk
    F93: 0,    // 활동방지벽 폭
    heelHaunchW: 0.3,  // 뒷굽 헌치 폭 (스템 접합부 국부 헌치; 높이는 J85)
    heelEdgeH: 0,      // 뒷굽 중간부 경사 높이 (기초 끝→헌치, 앞굽 B85의 뒷굽판)
    // 1.7 철근 (직경 Dxx, 간격 mm) — 공칭단면적은 직경으로부터 자동 산정. 다발은 'D22+D22'
    wallMainD: 'D22', wallMainS: 300,        // 벽체 수직 주철근
    wallHorD1: 'D22', wallHorS1: 300,        // 벽체 수평
    wallHorD2: 'D22', wallHorS2: 300,        // 벽체 수평
    heelMainD: 'D22+D22', heelMainS: 300,    // 뒷굽 주철근 상부
    baseHorD1: 'D22+D22', baseHorS1: 300,    // 저판 수평 상
    baseHorD2: 'D22+D22', baseHorS2: 300,    // 저판 수평 하
    toeMainD: 'D22+D22', toeMainS: 300,      // 앞굽 주철근
    toeHorD: 'D22+D22', toeHorS: 300,        // 앞굽 수평
    // 1.8 전단철근 (스터럽) — 직경 '없음'이면 φVs=0. Av=ab·1000/sx, φVs=φv·Av·fy·d/sy
    wallShearD: '없음', wallShearSx: 200, wallShearSy: 200,  // 벽체 전단철근
    heelShearD: '없음', heelShearSx: 200, heelShearSy: 200,  // 뒷굽 전단철근
    toeShearD:  '없음', toeShearSx: 200,  toeShearSy: 200,   // 앞굽 전단철근
  };

  // 표.2 내부마찰각에 따른 지지력계수 (Nc는 f1, Nr은 f1, Nq는 f)
  const BC_TABLE = [
    [0, 5.3, 0, 3.0], [5, 5.3, 0, 3.4], [10, 5.3, 0, 3.9],
    [15, 6.5, 1.2, 4.7], [20, 7.9, 2.0, 5.9], [25, 9.9, 3.3, 7.6],
    [28, 11.4, 4.4, 9.1], [32, 20.9, 10.6, 16.1], [36, 42.2, 30.5, 33.6],
    [40, 95.7, 114, 83.2],
  ];
  function interpCol(phi, col) {
    const t = BC_TABLE;
    if (phi <= t[0][0]) return t[0][col];
    if (phi >= t[t.length - 1][0]) return t[t.length - 1][col];
    for (let i = 0; i < t.length - 1; i++) {
      if (phi >= t[i][0] && phi <= t[i + 1][0]) {
        const r = (phi - t[i][0]) / (t[i + 1][0] - t[i][0]);
        return t[i][col] + r * (t[i + 1][col] - t[i][col]);
      }
    }
    return t[t.length - 1][col];
  }
  const bearingNc = phi1 => interpCol(phi1, 1);
  const bearingNr = phi1 => interpCol(phi1, 2);
  const bearingNq = phi => interpCol(phi, 3);

  const OK = b => (b ? 'O.K' : 'N.G');

  // KS D 3504 이형철근 공칭단면적 (mm²) — 직경 Dxx → 단면적
  const NOMINAL = {10:71.33, 13:126.7, 16:198.6, 19:286.5, 22:387.1, 25:506.7,
                   29:642.4, 32:794.2, 35:956.6, 38:1140, 41:1340, 43:1452, 51:2027, 57:2579};
  // 철근 표기('D13', 'D13+D13', '13' 등)로부터 공칭단면적 합 [mm²]
  function barArea(spec){
    if(spec==null || spec==='') return 0;
    return String(spec).split('+').reduce((sum,tok)=>{
      const mtc = String(tok).match(/(\d+(?:\.\d+)?)/);
      if(!mtc) return sum;
      const d = parseFloat(mtc[1]);
      return sum + (NOMINAL[d] != null ? NOMINAL[d] : Math.PI*d*d/4);  // 비표준 직경은 π d²/4
    }, 0);
  }

  function calc(I) {
    const R = {};
    const g = k => Number(I[k]);
    // 별칭
    const D66=g('D66'),E66=g('E66'),F66=g('F66'),B76=g('B76'),J76=g('J76'),
      C79=g('C79'),D79=g('D79'),F79=g('F79'),G79=g('G79'),
      B84=g('B84'),J84=g('J84'),B85=g('B85'),J85=g('J85'),B87=g('B87'),J87=g('J87'),
      J90=g('J90'),E93=g('E93'),F93=g('F93');
    const fck=g('fck'),fy=g('fy'),gc=g('gc'),
      gt=g('gt'),gsub=g('gsub'),phi=g('phi'),C=g('C'),alpha=g('alpha'),delta=g('delta'),
      gt1=g('gt1'),gsub1=g('gsub1'),phi1=g('phi1'),C1=g('C1'),m=g('m'),
      Ho=g('Ho'),Hw=g('Hw'),dt=g('dt'),dtw=g('dtw'),Ps=g('Ps'),Kh=g('Kh'),
      Rd=g('Rd'),Rl=g('Rl');

    // 지지력계수
    let Nc,Nr,Nq;
    if (I.autoN) { Nc=bearingNc(phi1); Nr=bearingNr(phi1); Nq=bearingNq(phi); }
    else { Nc=g('Nc'); Nr=g('Nr'); Nq=g('Nq'); }
    R.Nc=Nc; R.Nr=Nr; R.Nq=Nq;

    // 전체 치수
    const H = J76 + J84 + J85 + J87;                       // 총 높이
    const L = C79 + D79 + D66 + E66 + F66 + F79 + G79;     // 저판 폭 = B
    const Whh = Math.min(g('heelHaunchW'), G79);           // 뒷굽 헌치 폭(국부)
    const HE = g('heelEdgeH');                              // 뒷굽 중간부 경사 높이
    const Wf = G79 - Whh;                                   // 뒷굽 평탄부(경사부) 폭
    R.H = H; R.L = L; R.Whh = Whh; R.HE = HE; R.heelTop = J87+J85+HE;
    R.toeTop = B87+B85+B84;

    // ---- 2.1 상시 토압 ----
    const q = Math.round(atan(F66 / J76) * 10) / 10;       // 벽면경사각(deg), E180
    R.q = q;
    const temp = sin(phi + delta) * sin(phi - alpha) / (cos(q + delta) * cos(q - alpha));
    const Ka = (cos(phi - q) ** 2) / (cos(q) * cos(q) * cos(q + delta) * (1 + sqrt(temp)) ** 2);
    R.temp = temp; R.Ka = Ka;
    const cqd = cos(q + delta), sqd = sin(q + delta);
    // 주동토압 성분 (뒷채움/수중/물)
    const Pa1 = 0.5 * Ka * gt * (H - Hw) ** 2;
    const Pa2 = Ka * gt * (H - Hw) * Hw;
    const Pa3 = 0.5 * Ka * gsub * Hw ** 2;
    const Pa4 = 0.5 * GAMMA_W * Hw ** 2;
    const Pa = Pa1 + Pa2 + Pa3 + Pa4;
    const Pa_h = Pa * cqd, Pa_v = Pa * sqd;
    R.Pa1=Pa1;R.Pa2=Pa2;R.Pa3=Pa3;R.Pa4=Pa4;R.Pa=Pa;R.Pa_h=Pa_h;R.Pa_v=Pa_v;
    // 표면재하
    const Pas = Ka * Ps * H;
    const Pas_h = Pas * cqd, Pas_v = Pas * sqd;
    R.Pas=Pas;R.Pas_h=Pas_h;R.Pas_v=Pas_v;
    // 점착력 (인장, 감소)
    const Pac = 2 * C * H * sqrt(Ka);
    const Pac_h = Pac * cqd, Pac_v = Pac * cqd; // 엑셀: 둘 다 cos
    R.Pac=Pac;R.Pac_h=Pac_h;R.Pac_v=Pac_v;

    // ---- 2.2 지진시 토압 ----
    const beta = atan(Kh / (1 - Kh / 2));
    R.beta = beta;
    let tempe = sin(phi + delta) * sin(phi - alpha - beta) / (cos(q + delta + beta) * cos(alpha - q));
    if (tempe < 0) tempe = 0;
    const Kae = (cos(phi - q - beta) ** 2) /
      (cos(beta) * cos(q) ** 2 * cos(q + delta + beta) * (1 + sqrt(tempe)) ** 2);
    R.tempe = tempe; R.Kae = Kae;
    const Pae1 = 0.5 * Kae * gt * (H - Hw) ** 2;
    const Pae2 = Kae * gt * (H - Hw) * Hw;
    const Pae3 = 0.5 * Kae * gsub * Hw ** 2;
    const Pae4 = 0.5 * GAMMA_W * Hw ** 2;
    const Pae = Pae1 + Pae2 + Pae3 + Pae4;
    const Pae_h = Pae * cqd, Pae_v = Pae * sqd;
    R.Pae=Pae;R.Pae_h=Pae_h;R.Pae_v=Pae_v;

    // ---- 2.3 저항모멘트 (Mr, Moel) ----
    // 콘크리트 조각 [면적, 상시arm L, 지진arm He]
    const conc = [
      [E66*(J76+J84+J85+J87),           C79+D79+D66+E66/2,                  (B76+B84+B85+B87)/2],
      [D66*B76/2,                       C79+D79+D66*2/3,                    B87+B85+B84+B76/3],
      [F66*(J76+J84-HE)/2,              C79+D79+D66+E66+F66/3,              (J87+J85+HE)+(J76+J84-HE)/3],
      [D79*B84/2,                       C79+D79*2/3,                        B87+B85+B84/3],
      [F79*J84/2,                       C79+D79+D66+E66+F66+F79/3,          J87+J85+J84/3],
      [B85*C79/2,                       C79*2/3,                            B87+B85/3],
      [Whh*J85/2,                       C79+D79+D66+E66+F66+F79+Whh/3,      J87+HE+J85/3],
      [D79*(B85+B87),                   C79+D79/2,                          (B87+B85)/2],
      [D66*(B84+B85+B87),               C79+D79+D66/2,                      (B87+B85+B84)/2],
      [F66*(J85+J87+HE),                C79+D79+D66+E66+F66/2,              (J85+J87+HE)/2],
      [F79*(J87+J85),                   C79+D79+D66+E66+F66+F79/2,          (J87+J85)/2],
      [C79*B87,                         C79/2,                              B87/2],
      [G79*J87,                         C79+D79+D66+E66+F66+F79+G79/2,      J87/2],
      [F93*J90,                         E93+F93/2,                          0],  // 활동방지벽(지진arm 0)
      [Wf*HE/2,                         C79+D79+D66+E66+F66+F79+Whh+Wf/3,   J87+HE/3],   // C15 뒷굽 경사부 콘크리트
      [Whh*HE,                          C79+D79+D66+E66+F66+F79+Whh/2,      J87+HE/2],   // C16 뒷굽 헌치하부 콘크리트
    ];
    // 흙 조각 [면적, 상시arm, 지진arm]
    const soil = [
      [(G79+F79+F66)*(G79+F79+F66)*tan(alpha)/2, C79+D79+D66+E66+(F66+F79+G79)*2/3, J87+J85+J84+J76+((G79+F79+F66)*tan(alpha)*2/3)],
      [F66*J76/2,                        C79+D79+D66+E66+(F66*2/3),          J87+J85+J84+J76*2/3],
      [F79*J76,                          C79+D79+D66+E66+F66+F79/2,          J87+J85+J84+J76/2],
      [G79*(J76+J84-HE),                 C79+D79+D66+E66+F66+F79+G79/2,      (J87+J85+HE)+(J76+J84-HE)/2],
      [F79*J85/2,                        C79+D79+D66+E66+F66+F79*2/3,        J87+J85+J84*2/3],
      [Wf*J85,                           C79+D79+D66+E66+F66+F79+Whh+Wf/2,   J87+HE+J85/2],
      [Whh*J85/2,                        C79+D79+D66+E66+F66+F79+Whh*2/3,    J87+HE+J85*2/3],
      [Wf*HE/2,                          C79+D79+D66+E66+F66+F79+Whh+Wf*2/3, J87+2*HE/3],   // S8 뒷굽 경사부 상단 토괴
    ];
    const mkRows = (arr, unit) => arr.map(([V, Lm, He]) => {
      const W = V * unit, Mr = W * Lm, Moe = W * He * Kh;
      return { V, unit, W, L: Lm, He, Mr, Moe };
    });
    R.concRows = mkRows(conc, gc);
    R.soilRows = mkRows(soil, gt);
    // 상부 재하하중
    const Rdl = Rd + Rl;
    R.surRow = { W: Rdl, L: C79+D79+D66+E66/2, Mr: Rdl*(C79+D79+D66+E66/2) };
    // 합계 (엑셀 SUM 범위 반영: Moel은 활동방지벽(conc[13]) 제외)
    let Wsum=0, Mr=0, Moel=0;
    R.concRows.forEach((r,i)=>{ Wsum+=r.W; Mr+=r.Mr; if(i!==13) Moel+=r.Moe; });
    R.soilRows.forEach(r=>{ Wsum+=r.W; Mr+=r.Mr; Moel+=r.Moe; });
    Wsum+=R.surRow.W; Mr+=R.surRow.Mr; // 상부하중 지진arm 없음
    R.Wsum=Wsum; R.Mr=Mr; R.Moel=Moel;

    // ---- 3. 전도 ----
    const la = C79+D79+D66+E66+F66*2/3;
    const las = C79+D79+D66+E66+F66*1/2;
    R.la=la; R.las=las;
    const Mo = Pa_h*H/3 + (Pas_h*H - Pac_h*H)/2 - Pa_v*la - (Pas_v - Pac_v)*las;
    const Moe = Pae*H/2 + Moel;
    R.Mo=Mo; R.Moe=Moe;
    R.FSov = Mr/Mo;  R.FSov_ok = R.FSov>2;
    R.FSove = Mr/Moe; R.FSove_ok = R.FSove>1.5;

    // ---- 4. 지지력 ----
    const el = (Mr - Mo)/Wsum;
    const ele = (Mr - Moe)/Wsum;
    R.el=el; R.ele=ele;
    const e = Math.abs(L/2 - el);
    const ee = Math.abs(L/2 - ele);
    R.e=e; R.ee=ee;
    R.e_ok = e < L/6; R.ee_ok = ee < L/3; R.L6=L/6; R.L3=L/3;
    const B = L, Df = Ho, aSh = 1, bSh = 0.5;
    function bearing(Bw) {
      if (Hw <= 0) return aSh*C1*Nc + bSh*gt1*Bw*Nr + gt*Df*Nq;
      if (Hw <= Ho) return aSh*C1*Nc + bSh*gsub1*Bw*Nr + gt*(Df-Hw)*Nq + gsub*Hw*Nq;
      return aSh*C1*Nc + bSh*gsub1*Bw*Nr + gsub*Df*Nq;
    }
    const qu = bearing(B);
    const que = bearing(B - 2*ee);
    R.qu=qu; R.que=que; R.qa=qu/3; R.qae=que/3; R.Df=Df; R.B=B; R.aSh=aSh; R.bSh=bSh;
    R.Kp = (1+sin(phi1))/(1-sin(phi1));
    // 접지압 (상시)
    const Me = Wsum*(L/2 - el);
    const qtoe = Wsum/L + 6*Me/L**2;
    const qheel = Wsum/L - 6*Me/L**2;
    const qmax = Math.max(qtoe, qheel);
    R.Me=Me; R.qtoe=qtoe; R.qheel=qheel; R.qmax=qmax;
    R.bear_ok = R.qa > qmax;
    // 접지압 (지진)
    const Mee = Wsum*(L/2 - ele);
    const qtoee = Wsum/L + 6*Mee/L**2;
    const qheele = Wsum/L - 6*Mee/L**2;
    const qmaxe = Math.max(qtoee, qheele);
    R.Mee=Mee; R.qtoee=qtoee; R.qheele=qheele; R.qmaxe=qmaxe;
    R.beare_ok = R.qae > qmaxe;
    // 기타 접지압
    const Ltoe = C79 + D79;
    const Lk = E93;
    R.Ltoe = Ltoe;
    R.qk       = qtoe  - (qtoe - qheel)*Lk/L;
    R.qtoe_shear  = qtoe  - (qtoe - qheel)*(C79+D79-B87-B85+dt)/L;
    R.qtoe_moment = qtoe  - (qtoe - qheel)*(C79+D79)/L;
    R.qke      = qtoee - (qtoee - qheele)*Lk/L;
    R.qtoe_sheare  = qtoee - (qtoee - qheele)*(C79+D79-B87-B85+dt)/L;
    R.qtoe_momente = qtoee - (qtoee - qheele)*(C79+D79)/L;

    // ---- 5. 활동 ----
    const m1 = tan(phi1);
    R.m1 = m1;
    let Fslide;
    if (J90 <= 0) Fslide = C1*L + m*Wsum;
    else { const U1=0.5*Lk*(qtoe+R.qk), U2=0.5*(L-Lk)*(R.qk+qheel); Fslide=C1*Lk+m1*U1+m*U2; R.U1=U1;R.U2=U2; }
    R.Fslide = Fslide;
    const U1e = 0.5*Lk*(qtoee + R.qke);
    const U2e = 0.5*(L - Lk)*(R.qke + qheele);
    const Fe = C1*Lk + m1*U1e + m*U2e;
    R.U1e=U1e; R.U2e=U2e; R.Fe=Fe;
    const Hk = B87;
    const Pp = 0.5*R.Kp*gt*((Ho+Hk)**2 - Ho**2);
    R.Hk=Hk; R.Pp=Pp;
    R.FSsl = (Fslide + Pp)/(Pa_h + Pas_h - Pac_h);  R.FSsl_ok = R.FSsl>2;
    R.FSsle = (Fe + Pp)/Pae;  R.FSsle_ok = R.FSsle>1.5;

    // ===== 부재설계 공통 (정합 SI) =====
    const beta1 = fck<=28 ? 0.85 : Math.max(0.85 - 0.007*(fck-28), 0.65);
    const rho_b = 0.85*fck*beta1*600/(fy*(600+fy));
    const rho_max = 0.75*rho_b;
    R.beta1=beta1; R.rho_b=rho_b; R.rho_max=rho_max; R.fck=fck; R.fy=fy;
    // 전단철근 입력 → member() 전달용 객체 (직경 '없음'이면 null)
    const shr = p => { const dd=I[p+'ShearD']; return (dd&&dd!=='없음'&&barArea(dd)>0)? {dia:dd, sx:g(p+'ShearSx'), sy:g(p+'ShearSy')} : null; };
    // 부재 설계 헬퍼: d[m], 철근표기 bar('D13'/'D13+D13'), 간격 s[mm], shear{dia,sx,sy}
    function member(d_m, bar, s, Mu, Mue, Vu, Vue, shear) {
      const b = 1000, d = d_m*1000;                 // mm
      const Abar = barArea(bar);                     // 공칭단면적(간격당) mm²
      const As = Abar*1000/s;                        // 사용철근량 mm²/m
      const rho = As/(b*d);
      const a = As*fy/(0.85*fck*b);                  // mm
      const phiMn = 0.85*As*fy*(d - a/2)/1e6;        // kN·m
      const phiVc = 0.75*(1/6)*sqrt(fck)*b*d/1e3;     // kN (콘크리트 전단강도)
      // 전단철근 기여 (KDS 강도설계법: Vs = Av·fy·d/s), Av = 1m폭당 전단철근 단면적
      let Av=0, phiVs=0, ab=0;
      if (shear && shear.dia && shear.sx>0 && shear.sy>0) {
        ab = barArea(shear.dia);                     // 전단철근 1가닥 공칭단면적 mm²
        Av = ab*1000/shear.sx;                       // mm²/m (가로간격 sx당 다리수 환산)
        phiVs = 0.75*Av*fy*d/shear.sy/1e3;           // kN
      }
      const phiVsMax = 0.75*(2/3)*sqrt(fck)*b*d/1e3;  // Vs 상한 (KDS)
      const phiVsCapped = phiVs > phiVsMax;
      if (phiVsCapped) phiVs = phiVsMax;
      const phiVn = phiVc + phiVs;                    // 설계전단강도 φVn = φVc + φVs
      // 최소철근비
      function rmin(M) {
        const Rn = M*1e6/(0.85*b*d*d);               // MPa
        const inside = 1 - 2*Rn/(0.85*fck);
        const rreq = inside<0 ? Infinity : 0.85*fck/fy*(1 - sqrt(inside));
        const r1 = 0.25*sqrt(fck)/fy, r2 = 1.4/fy, r3 = 4/3*rreq;
        return { Rn, rreq, r1, r2, r3, rmin: Math.min(Math.max(r1,r2), r3) };
      }
      const out = { d, b, bar, Abar, s, As, rho, a, phiMn, phiVc, phiVs, phiVn, Av, ab,
        shear: (shear&&phiVs>0)? shear : null, phiVsMax, phiVsCapped,
        rho_ok: rho < rho_max,
        Mn_ok: phiMn > Mu, Mne_ok: Mue==null ? null : phiMn > Mue,
        Vn_ok: phiVn > Vu, Vne_ok: Vue==null ? null : phiVn > Vue,
        Mu, Mue, Vu, Vue };
      out.minS = rmin(Mu);
      out.min_ok = rho > out.minS.rmin;
      if (Mue!=null){ out.minSe = rmin(Mue); out.mine_ok = rho > out.minSe.rmin; }
      return out;
    }
    R.member = member;

    // ---- 6. 뒷굽판 ----
    // 상시 하중 (하향: 콘크리트 1.3, 흙 1.7, 표면재하 2.15)
    const heelC = [
      [G79*J87,      gc, G79/2+F79],
      [Whh*J85/2,    gc, Whh*1/3+F79],
      [F79*(J87+J85),gc, F79/2],
      [F79*J84/2,    gc, F79*1/3],
      [Wf*HE/2,      gc, Whh+Wf/3+F79],   // 뒷굽 경사부 콘크리트
      [Whh*HE,       gc, Whh/2+F79],      // 뒷굽 헌치하부 콘크리트
    ];
    const heelS = [
      [(tan(alpha)*(F66+F79+G79)-tan(alpha)*F66)*(G79+F79)/2, gt, (G79+F79)*2/3],
      [tan(alpha)*F66*(F79+G79), gt, (F79+G79)/2],
      [J76*F79,      gt, F79/2],
      [(J76+J84-HE)*G79,gt, G79/2+F79],
      [F79*J84/2,    gt, F79*2/3],
      [Wf*J85,       gt, Whh+Wf/2+F79],
      [Whh*J85/2,    gt, Whh*2/3+F79],
      [Wf*HE/2,      gt, Whh+Wf*2/3+F79],  // 뒷굽 경사부 상단 토괴
    ];
    let Vu_heel=0, Mu_heel=0; R.heelRows=[];
    heelC.forEach(([V,u,arm])=>{ const W=1.3*V*u; Vu_heel+=W; Mu_heel+=W*arm; R.heelRows.push({V,u,fac:1.3,W,arm,M:W*arm}); });
    heelS.forEach(([V,u,arm])=>{ const W=1.7*V*u; Vu_heel+=W; Mu_heel+=W*arm; R.heelRows.push({V,u,fac:1.7,W,arm,M:W*arm}); });
    const PsHeel = 2.15*Ps*(G79+F79);
    Vu_heel += PsHeel;  // 표면재하 전단에는 포함(엑셀 E530), 모멘트에는 미포함(G530)
    R.PsHeel=PsHeel; R.Vu_heel=Vu_heel; R.Mu_heel=Mu_heel;
    const d_heel = J85 + J87 + HE - dt;
    R.heel = member(d_heel, I.heelMainD, g('heelMainS'), Mu_heel, null, Vu_heel, null, shr('heel'));
    // 뒷굽 수평 온도철근비
    const dH = (J85+J87+J87)/2 - dt;
    R.heelTempRho = barArea(I.baseHorD1)/(g('baseHorS1')*dH*1000) + barArea(I.baseHorD2)/(g('baseHorS2')*dH*1000);
    R.tempRhoMin = fy>400 ? 0.002*400/fy : 0.002;
    R.heelTemp_ok = R.heelTempRho > R.tempRhoMin;

    // ---- 7. 앞굽판 ---- (상향 접지압 지배)
    // 상시
    const toeC = [
      [D79*B84/2, gc, D79*1/3],
      [C79*B85/2, gc, C79*1/3+D79],
      [C79*B87,   gc, C79/2+D79],
      [D79*(B85+B87), gc, D79/2],
    ];
    let Vu_toe=0, Mu_toe=0; R.toeRows=[];
    // 하향(콘크리트 자중) 1.3
    toeC.forEach(([V,u,arm])=>{ const W=1.3*V*u; R.toeRows.push({no:'c',V,W,arm,M:W*arm,dir:-1}); });
    // 상향 접지압 5,6 (1.7)
    const toe5 = 1.7*R.qtoe_moment*(C79+D79);
    const toe6 = 1.7*0.5*(qtoe - R.qtoe_moment)*(C79+D79);
    const arm5 = (C79+D79)/2, arm6 = 2/3*(C79+D79);
    R.toe5=toe5; R.toe6=toe6;
    // Vu = (5+6) - (1+2+3+4);  Mu = M5+M6 - (M1+M2+M3+M4)
    let sumCW=0, sumCM=0;
    toeC.forEach(([V,u,arm])=>{ const W=1.3*V*u; sumCW+=W; sumCM+=W*arm; });
    Vu_toe = toe5 + toe6 - sumCW;
    Mu_toe = toe5*arm5 + toe6*arm6 - sumCM;
    R.Vu_toe=Vu_toe; R.Mu_toe=Mu_toe;
    // 지진시 (콘크리트 1.0, 접지압 1.0)
    let sumCWe=0, sumCMe=0;
    toeC.forEach(([V,u,arm])=>{ const W=1.0*V*u; sumCWe+=W; sumCMe+=W*arm; });
    const toe5e = 1.0*R.qtoe_momente*(C79+D79);
    const toe6e = 1.0*0.5*(qtoee - R.qtoe_momente)*(C79+D79);
    const arm6e = 1/3*(C79+D79);
    R.toe5e=toe5e; R.toe6e=toe6e;
    const Vu_toee = toe5e + toe6e - sumCWe;
    const Mu_toee = toe5e*arm5 + toe6e*arm6e - sumCMe;
    R.Vu_toee=Vu_toee; R.Mu_toee=Mu_toee;
    const d_toe = B85 + B87 - dt;
    R.toe = member(d_toe, I.toeMainD, g('toeMainS'), Mu_toe, Mu_toee, Vu_toe, Vu_toee, shr('toe'));
    const dT = (B87+B85+B87)/2 - dt;
    R.toeTempRho = barArea(I.toeHorD)/(g('toeHorS')*dT*1000) + barArea(I.baseHorD2)/(g('baseHorS2')*dT*1000);
    R.toeTemp_ok = R.toeTempRho > R.tempRhoMin;

    // ---- 8. 벽체 ----
    const Ha = J76;
    const twall = E66 + F66 + D66;
    R.Ha=Ha; R.twall=twall;
    const cqd_w = cos(q + delta);
    const Pa_wall = 0.5*Ka*gt*Ha**2;
    const Pah_wall = Pa_wall*cqd_w;
    const Pah_walls = Ka*Ps*Ha*cqd_w;
    const Pah_wallc = 2*C*Ha*sqrt(Ka)*cqd_w;
    R.Pa_wall=Pa_wall; R.Pah_wall=Pah_wall; R.Pah_walls=Pah_walls; R.Pah_wallc=Pah_wallc;
    const Pa_walle = 0.5*Kae*gt*Ha**2;
    const Pah_walle = Pa_walle*cqd_w;
    R.Pa_walle=Pa_walle; R.Pah_walle=Pah_walle;
    const Vu_wall = 1.7*Pah_wall + 2.15*Pah_walls - 2.15*Pah_wallc;
    const Vu_walle = 1.0*Pah_walle;
    const Mu_wall = 1.7*Pah_wall*Ha/3 + 2.15*(Pah_walls - Pah_wallc)*Ha/2;
    const Mu_walle = 1.0*Pah_walle*Ha/2;
    R.Vu_wall=Vu_wall; R.Vu_walle=Vu_walle; R.Mu_wall=Mu_wall; R.Mu_walle=Mu_walle;
    const d_wall = twall - dtw;
    R.wall = member(d_wall, I.wallMainD, g('wallMainS'), Mu_wall, Mu_walle, Vu_wall, Vu_walle, shr('wall'));
    const dW = twall - dtw;
    R.wallTempRho = barArea(I.wallHorD2)/(g('wallHorS2')*dW*1000) + barArea(I.wallHorD1)/(g('wallHorS1')*dW*1000);
    R.wallTemp_ok = R.wallTempRho > R.tempRhoMin;

    return R;
  }

  const API = { DEFAULTS, calc, OK, bearingNc, bearingNr, bearingNq, BC_TABLE, barArea };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.RWALL = API;
})(typeof window !== 'undefined' ? window : this);
