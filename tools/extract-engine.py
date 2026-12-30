# -*- coding: utf-8 -*-
"""Детерминированная сборка src/core/engine.ts из монолита Crimson-Pit (ветка second)."""
import os, re, sys
# По умолчанию берём исходник из соседнего клона Crimson-Pit (ветка second):
#   git clone -b second https://github.com/billythebully03/Crimson-Pit ../Crimson-Pit
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC=os.environ.get('CRIMSON_PIT_ENGINE', os.path.join(ROOT,'..','Crimson-Pit','src','game','engine.ts'))
OUT=os.environ.get('DUMMY_PIT_ENGINE_OUT', os.path.join(ROOT,'src','core','engine.ts'))

orig=open(SRC,encoding='utf-8').read().split('\n')
def rng(a,b): return orig[a-1:b]

header = '''// @ts-nocheck
/*  Dummy Pit — боевое ядро (вырезано из Crimson-Pit / PIBS-DUMMY-FURY).
 *
 *  UTILS ............. математика, константы мира, вес/рост/хп
 *  POSES / FK ........ риг, прямая и обратная кинематика, позы
 *  PIXEL-ART SKINS ... попиксельные спрайты тел всех персонажей
 *  WOUNDS ............ синяки, ссадины, царапины, рваная одежда
 *  SKIN DRAW HELPERS . отрисовка тела, ран, плаща Хоумлендера, крови на коже
 *  FX / PIXEL BLOOD .. капли, брызги, пятна, искры, следы
 *  RAGDOLL ........... верле-регдолл с суставами и лимитами
 *  FIGHTER ........... тело, комбат, урон, захваты, броски, нокдауны
 *  AUTONOMOUS BRAWL .. боевой ИИ без социального слоя
 *
 *  Чего здесь нет: звука, меню, паузы, выбора карты, предметов и песочницы,
 *  социального ИИ, способностей ядра (лазер, бита, пистолет, утка), моста,
 *  фонарей, камеры. Карта — статичная, в src/core/arena.ts, способности
 *  персонажей — в src/core/abilities.ts.
 */
import { BloodField } from './blood';
import { CHARACTER_STATS } from './PibsPhy6/WeightPhysic';
import { TIE_N, TIE_SEG, CAPE_N, CAPE_SEG } from './PibsPhy6/ClothPhysic';
import { RK } from './PibsPhy6/BodyPhysic';
import { laserCutGeometry, splitArticulated, updateArticulated } from './severed';
import { ragdollFloor, ragdollSurface, ragdollPropImpact } from './physics';
import { createBrain, roomFor } from './brains';
import { Game } from './world';
'''

audio = '''/* ============================ AUDIO ============================ */
// Звук из проекта убран. Все вызовы Snd.* остаются безопасными пустышками,
// чтобы боевой код не обрастал проверками.
const Snd = new Proxy({}, { get: () => () => {} });
'''

parts=[header, '\n'.join(rng(23,66)), audio, '\n'.join(rng(118,5296)),
       '\n'.join(rng(5492,5501)), '\n'.join(rng(5529,5592)), '\n'.join(rng(5593,5597))]
lines='\n'.join(parts).split('\n')

class S:
    def __init__(s,L): s.L=L
    def t(s): return '\n'.join(s.L)
    def find(s,pat,start=0):
        for i in range(start,len(s.L)):
            if re.search(pat,s.L[i]): return i
        return -1
    def end(s,i):
        d=0; j=i; started=False
        while j<len(s.L):
            line=s.L[j]; k=0
            while k<len(line):
                ch=line[k]
                if ch in '"\'`':
                    q=ch;k+=1
                    while k<len(line):
                        if line[k]=='\\': k+=2;continue
                        if line[k]==q: break
                        k+=1
                elif ch=='/' and k+1<len(line) and line[k+1]=='/': break
                elif ch=='/' and k+1<len(line) and line[k+1]=='*':
                    e=line.find('*/',k+2); k=len(line) if e<0 else e+2; continue
                elif ch=='{': d+=1;started=True
                elif ch=='}':
                    d-=1
                    if started and d==0: return j
                k+=1
            j+=1
        raise RuntimeError('unbalanced @%d'%i)
    def rm(s,pat):
        if not pat.startswith('^'): pat=re.escape(pat)
        i=s.find(pat)
        if i<0: raise RuntimeError('nf '+pat)
        j=s.end(i); del s.L[i:j+1]
    def rm_line(s,pat):
        if not pat.startswith('^'): pat=re.escape(pat)
        i=s.find(pat)
        if i<0: raise RuntimeError('nf '+pat)
        del s.L[i]
    def cut(s,open_pat,stop_pat,label=''):
        if not open_pat.startswith('^'): open_pat=re.escape(open_pat)
        if not stop_pat.startswith('^'): stop_pat=re.escape(stop_pat)
        i=s.find(open_pat); j=s.find(stop_pat,i+1)
        if i<0 or j<0: raise RuntimeError('cut %s %s'%(open_pat,label))
        del s.L[i:j]
    def rep(s,old,new):
        t=s.t(); n=t.count(old)
        if n!=1: raise RuntimeError('rep %d %r'%(n,old[:70]))
        s.L=t.replace(old,new).split('\n')

s=S(lines)

# PibsPhy6: набор костей регдолла живёт в модуле физики тела
s.rep("const RK=['head','neck','pel','eN','wN','eF','wF','kN','aN','kF','aF'];", "")

# PibsPhy6 вместо продублированных констант
s.rep("const TIE_N=6, TIE_SEG=9;", "")
s.rep("const CAPE_N=7, CAPE_SEG=19;", "")
i=s.find(r"^const WSTATS=\{$")
j=i+1
while not re.match(r"^\};$", s.L[j]): j+=1
s.L[i:j+1]=["// PibsPhy6/WeightPhysic: вес, рост, хп и множители. Тяжелее — медленнее и",
            "// сложнее сбить с ног; масса учитывается в регдолле. Саламанки оставлены",
            "// таблицей, хотя в спавне их нет.",
            "const WSTATS={...CHARACTER_STATS,",
            "  salamanca:{weight:86,height:185,hp:100,speedMul:.98,knockResist:.5,ragMass:1.12},",
            "  salamanca_axe:{weight:86,height:185,hp:100,speedMul:.98,knockResist:.5,ragMass:1.12}",
            "};"]

# 1. оружие/способности: таблицы
s.cut(r"^/\* ---- Negan: two-handed swings", r"^/\* ---- Dive kick \(running leap\)")
i=s.find(r"^/\* ---- Dive kick \(running leap\)")
s.L.insert(i, "// Оружия и способностей нет: у всех персонажей один набор ударов.\nconst atkSetFor=()=>ATK;\n")

# 2. startAttack
s.rep("""  startAttack(i,boxing=false){
    const item=this.carriedProp?.kind;
    if(item==='pistol'&&!boxing)return false; // firing has its own timing and magazine
    const heldSet=item==='bat'?ATK_BAT:item==='guitar'?ATK_GUITAR:null;
    const set=boxing?(this.skin==='homelander'?ATK_HL:ATK):(heldSet||atkSetFor(this.skin));
    let a=set[i];
    if(!a)return false;
    if(!boxing&&!a.air&&isLucilleAttack(this,a)){
      const target=Game.fighters.find(o=>o!==this&&!areAllies(this,o)&&o.hp>0&&o.hp<=BAT_FINISH.dmg&&o.canBeHit()&&
        Math.abs(o.x-this.x)<145&&Math.abs((o.gy-o.y)-(this.gy-this.y))<110);
      if(target)a=BAT_FINISH;
    }
""","""  startAttack(i,boxing=false){
    const a=ATK[i];
    if(!a)return false;
""")

# 3. оружейная графика
s.rm_line(r"^const BAT_SPR=getBatSprite\(\);")
s.rm_line(r"^function isWeaponSkin\(skin\)")
for p in [r"^function drawBat\(g,f\)", r"^function stowsBat\(f\)", r"^function drawStowedBat\(g,f\)",
          r"^function drawDroppedBat\(g,b\)",
          r"^function drawPistolSupportHand\(ctx,f\)", r"^function radioBehindBody\(f\)",
          r"^function visualFighter\(skin,x,gy,dir,pose\)",
          r"^function familyCutawayActors\(s,W\)", r"^function drawFamilyCutaway\(game,ctx,W,H,s\)",
          r"^export function drawMenuBust\(canvas,skin\)"]:
    s.rm(p)

# отражение в луже
i=s.find(r"^function drawReflectedFighter\(g,f\)"); j=s.end(i)
del s.L[i:j+1]
s.L.insert(i, """function drawReflectedFighter(g,f){
  drawFighterBody(g,f);drawFighterHead(g,f);drawFighterFrontArm(g,f);
}""")

# 4. регдолл/поза: без биты
s.rep("""    // While alive, Lucille stays in Negan's near hand (1-handed); upon death he lets go of it.
    if(isWeaponSkin(f.skin)&&f.hp>0&&!f.batLost){
      let dx=P.wN.x-P.eN.x,dy=P.wN.y-P.eN.y;const l=Math.hypot(dx,dy)||1;
      R.bd=clampBatFloor(P.wN.x,P.wN.y,dx/l,dy/l,f.gy);
    }
""","")
s.rep("case 'getup':return sampleKF(isWeaponSkin(this.skin)?GETUP_NEGAN:isHL?GETUP_HL:GETUP,",
      "case 'getup':return sampleKF(isHL?GETUP_HL:GETUP,")
s.rep("""    const heldKind=this.carriedProp?.kind;
    const heldSignature=['bat','guitar'].includes(heldKind)&&!this.boxing&&
      this.state!=='prop_pickup'&&!stowsCarriedWeapon(this);
    const hasBat=(isWeaponSkin(this.skin)&&this.hp>0&&!this.batLost&&!stowsBat(this))||
      (this.hp>0&&(heldSignature||(this.state==='attack'&&!this.boxing&&['bat','guitar'].includes(heldKind))));
""","")
s.rep("""    let R=computeRig(pose,this.x,this.gy,this.y+(this.hoverY||0),this.dir,hasBat);
    if(hasBat&&this.state==='attack'&&((this.skin==='negan'||this.skin==='chester')||heldSignature)&&R.bd){
      // The longer barrel / guitar body must not sweep through the floor.
      // Re-seat the far hand on the corrected direction when it is clamped.
      const raw=R.bd,limited=clampBatFloor(R.wN.x,R.wN.y,raw.x,raw.y,this.gy-7);
      if(Math.abs(limited.x-raw.x)+Math.abs(limited.y-raw.y)>.0001){
        R.bd=limited;
        aimArmWorld(R,'F',R.wN.x+limited.x*8.5,R.wN.y+limited.y*8.5);
      }
    }
""","""    let R=computeRig(pose,this.x,this.gy,this.y+(this.hoverY||0),this.dir,false);
""")
s.rep("    if(this.state!=='idle'||this.hp<=0||this.y>5||this.boxCD>0||WEAPON_KINDS.includes(this.carriedProp?.kind))return false;",
      "    if(this.state!=='idle'||this.hp<=0||this.y>5||this.boxCD>0)return false;")

# 5. танцы (только 5 строк) и поза утки
s.rm_line(r"^const DANCE_HOME=")
s.rm_line(r"^const DANCE_DUR=")
s.rm_line(r"^const danceKF=")
i=s.find(r"^const DANCE_KF=\[$"); j=i+1
while not re.match(r"^\];$", s.L[j]): j+=1
del s.L[i:j+1]
i=s.find(r"^const DUCK_AIM_KF=KF\(\[$"); j=i+1
while not re.match(r"^\]\);$", s.L[j]): j+=1
del s.L[i:j+1]

# 6. состояния и позы
s.cut(r"^     case 'sit_enter':\{", r"^     case 'attack':\{", 'states')
s.cut(r"^     case 'sit_enter':return sampleKF", r"^     case 'dash':\{", 'poses social')
s.cut(r"^     case 'pistol_fire':", r"^     case 'attack':return sampleKF", 'poses pistol')

# 7. позы с предметами (radio/prop_pickup/radio_use)
i=s.find(r"^    if\(this\.carriedProp\?\.kind==='radio'&&!\['radio_use','prop_pickup'\]")
j=s.find(r"^    if\(this\.state==='bullet_react'", i)
del s.L[i:j]
s.rm_line(r"^    if\(heldKind==='pistol'")

# 8. методы: пистолет, утка, лазер
for p in [r"^  startPistolShot\(target\)", r"^  startPistolReload\(\)",
          r"^  startDuckThrow\(target\)", r"^  takeDuckHit\(duck,damage,dir,speed\)",
          r"^  updateLaser\(dt,all,target\)", r"^  laserEye\(\)", r"^  takeLaser\(att,pt,first\)",
          r"^function addLaserRip\(f,mark\)", r"^  handDamage\(a,vic\)"]:
    s.rm(p)

# 9. вызовы
s.L=[l for l in s.L if 'noticeSocialHit' not in l and 'handDamage(' not in l]
for sub in ["if(a.laser){this.updateLaser(dt,allFighters,targetOpp);}",
            "if(this.carriedProp)positionCarried(this);",
            "dropAllCarried(this);endSocial(this);this.propSupport=null;",
            "if(Game.socialMode&&!socialCombatPair(this,o))continue;",
            "if(this.lz&&!(this.state==='attack'&&this.atk&&this.atk.laser))this.lz=null;",
            "const back=f.weaponSlots?.back;if(back&&equipCarried(f,back))return;"]:
    s.rm_line(sub)

# 10. выстрел из пистолета
i=s.find(r"    if\(this\.gunShotPending\)\{"); j=s.find(r"    if\(this\.laserSlice",i)
del s.L[i:j]

# 11. удар по мебели в tryHit
i=s.find(r"^    if\(Game\.props\.length\)\{"); j=s.find(r"^    for\(const o of candidates\)\{", i)
del s.L[i:j]

# 12. update(): гитары, пистолет
i=s.find(r"^    const guitars=\[\];"); j=s.find(r"^    const isHL=this\.skin==='homelander';", i)
del s.L[i:j]
i=s.find(r"^    const gun=this\.carriedProp\?\.kind==='pistol'"); j=s.find(r"^    this\.rollBlindT=", i)
del s.L[i:j]
s.L=[l for l in s.L if 'this.gunCD=Math.max' not in l and "if(this.skin==='tubtrooper')this.duckCD=Math.max" not in l]

# 13. ИИ: пистолет, утка, лазер
i=s.find(r"^    if\(f\.carriedProp\?\.kind==='pistol'&&Math\.abs\(f\.gy-o\.gy\)<30\)"); j=s.end(i)
del s.L[i:j+1]
i=s.find(r"^    // Tubtrooper usually makes room for a clear throw"); j=s.find(r"^    const incoming=", i)
del s.L[i:j]
i=s.find(r"^      if\(f\.skin==='tubtrooper'&&!this\.chargeDuckDecided"); j=s.end(i)
del s.L[i:j+1]
s.rep("""    if(dist>310&&this.farCD<=0){
      this.farCD=rnd(1.5,3);
      if(f.skin==='homelander'&&this.laserCD<=0&&Math.random()<.5){c.laser=true;this.laserCD=rnd(5,9);return;}
      if(Math.random()<.5){this.startCharge(dist);return;}
    }
""","""    if(dist>310&&this.farCD<=0){
      this.farCD=rnd(1.5,3);
      if(Math.random()<.5){this.startCharge(dist);return;}
    }
""")
s.rm_line("        if(f.skin==='homelander'&&this.laserCD<=0&&dist>180){c.laser=true;this.laserCD=rnd(5,9);this.setMode('engage');return;}")
i=s.find(r"^    if\(f\.skin==='homelander'&&dist>200&&dist<760&&this\.laserCD<=0")
del s.L[i:i+3]
# строка кулдаунов содержит laserCD — из неё вырезаем только лазер
s.rep("this.attackWait-=dt;this.hopCD-=dt;this.farCD-=dt;this.laserCD-=dt;",
      "this.attackWait-=dt;this.hopCD-=dt;this.farCD-=dt;")


# ------------------------------------------------------------------ 15. темп боя и класс летунов
s.rep("""import { ragdollFloor, ragdollSurface, ragdollPropImpact } from './physics';""",
"""import { ragdollFloor, ragdollSurface, ragdollPropImpact } from './physics';
import { postHitTick, flourishPose } from './combat';""")

# тик темпа/полёта до машины состояний
s.rep("""    this.t+=dt;this.st+=dt;const c=this.ctrl;""",
"""    this.t+=dt;this.st+=dt;const c=this.ctrl;
    postHitTick(this,dt);""")

# состояния: оглушение и весь полёт
s.rep("""    switch(this.state){
     case 'spawn':{""",
"""    switch(this.state){
     case 'spawn':{""")

# позы: оглушение и «человеческие» микро-действия важнее обычной позы состояния
s.rep("""    const s=this.state,t=this.t,isHL=this.skin==='homelander';
    switch(s){""",
"""    const s=this.state,t=this.t,isHL=this.skin==='homelander';
    if(this.flourishT>0)return flourishPose(this);
    switch(s){""")

# подсечка: низкая поза, передняя нога идёт по полу, руки в стороны для баланса
s.rep("const UPR_S={H:90,tl:-8,px:14,a2:135,e2:22,a1:30,e1:130,f1x:30,f2x:-20,f2h:8,fa2:50,hd:-10,mo:.8};",
      """const UPR_S={H:90,tl:-8,px:14,a2:135,e2:22,a1:30,e1:130,f1x:30,f2x:-20,f2h:8,fa2:50,hd:-10,mo:.8};
const SWP_A={H:56,tl:-14,px:0,hd:14,a1:6,e1:92,c1:1,a2:50,e2:88,c2:1,f1x:12,f1h:22,fa1:58,f2x:-18,f2h:2,fa2:12,mo:.25};
const SWP_S={H:40,tl:-20,px:10,hd:12,a1:-34,e1:60,c1:1,a2:40,e2:100,c2:1,f1x:96,f1h:4,fa1:4,f2x:-26,f2h:2,fa2:92,mo:.5};""")

s.rep("""  kf:KF([[0,AIRL],[.08,Object.assign({},AIRL,{tl:12,a1:30,e1:110})],[.13,AIR_S],[.26,AIR_S],[.4,Object.assign({},AIRL,{tl:8})]])}""",
"""  kf:KF([[0,AIRL],[.08,Object.assign({},AIRL,{tl:12,a1:30,e1:110})],[.13,AIR_S],[.26,AIR_S],[.4,Object.assign({},AIRL,{tl:8})]])},
// Подсечка: бьёт по ногам и роняет, почти не отбрасывая. Нужна там, где
// кулаком не достать — по бегущему на тебя или по тому, кто заслонился.
{n:'sweep',dur:.62,hs:.18,he:.34,cancel:.42,reach:128,dmg:3,zone:'torso',pw:.45,stun:.5,kb:20,
  launch:true,lvx:95,lvy:190,fist:null,lt:.04,lunge:230,y:[18,92],
  kf:KF([[0,{}],[.11,SWP_A],[.2,SWP_S],[.34,SWP_S],[.62,{}]])}""")

# ИИ может попросить конкретный приём, а не только «следующий по серии»
s.rep("""        const next=this.comboT<.6?this.comboStep:0;
        this.startAttack(next);""",
"""        const want=c.atk;
        c.atk=undefined;
        const next=want!==undefined?want:(this.comboT<.6?this.comboStep:0);
        this.startAttack(next);""")

# парение в воздухе — как в оригинале

# плащ: на малой скорости висит вниз, на большой уносится назад
s.rep("bx*(180+wave*190)*fk", "bx*(70+wave*170)*fk*(.4+fastK*1.35)")
s.rep("by*(140+wave*190)*fk", "by*(55+wave*150)*fk*(.4+fastK*1.35)")

# кровь ложится на линию пола: профиль, без ухода в глубину плиты
s.rep("fy:floor+field.range(2,20),floor,venous,life:2.5,fleck,shape",
      "fy:floor-field.range(0,3),floor,venous,life:2.5,fleck,shape")
s.rep("""fy:floor+field.range(2,20),floor,venous,
      life:1.2""", """fy:floor-field.range(0,3),floor,venous,
      life:1.2""")
s.rep("fy:floor+field.range(2,15)", "fy:floor-field.range(1,5)")

# капля приносит на пол свой вектор: пятно вытягивается мазком
s.rep("  stamp(x,y,r,vx,venous=false,floor=this.floorY){this.bloodField.add(x,y,'hit',r,venous,floor);}",
      "  stamp(x,y,r,vx,venous=false,floor=this.floorY){this.bloodField.add(x,y,'hit',r,venous,floor,vx);}")

# головы чуть крупнее: портрет читается в профиль
s.rep("const height = f.skin === 'tubtrooper' ? 49 : 44;",
      "const height = f.skin === 'tubtrooper' ? 54 : 48;")

# оглушённого бьют больнее
# урон без множителей: состояния «плывёт» больше нет

# серия попаданий и тяжёлый удар в голову
s.rep("""    else{
      this.state='hit';this.st=0;this.stunT=a.stun;this.hitZone=a.zone==='head'?'head':'body';this.vx=att.dir*a.kb;this.invT=0;
      if(a.pull)this.x=clamp(att.x+att.dir*a.pull,this.minX,this.maxX);
    }""",
"""    else{
      this.state='hit';this.st=0;this.stunT=a.stun;this.hitZone=a.zone==='head'?'head':'body';this.vx=att.dir*a.kb;this.invT=0;
      // Кто ударил — запоминаем: пригодится и для контратаки, и для мести.
      this.lastAttacker=att;this.revengeOn=att;this.revengeT=3.2;
      if(a.pull)this.x=clamp(att.x+att.dir*a.pull,this.minX,this.maxX);
    }""")

# баланс ударов: слабее урон, длиннее оглушение — обмен читается
s.rep("reach:112,dmg:5,zone:'head',pw:.4,stun:.34", "reach:112,dmg:4,zone:'head',pw:.4,stun:.44")
s.rep("reach:116,dmg:6,zone:'head',pw:.55,stun:.4", "reach:116,dmg:6,zone:'head',pw:.55,stun:.52")
s.rep("reach:104,dmg:7,zone:'torso',pw:.68,stun:.5", "reach:104,dmg:8,zone:'torso',pw:.68,stun:.64")
s.rep("reach:108,dmg:11,zone:'head',pw:1", "reach:108,dmg:13,zone:'head',pw:1")
# пауза между ударами ИИ чуть короче — бой не превращается в перестрелку паузами
s.rep("c.punch=true;\n      this.attackWait=rnd(.72,1.05);", "c.punch=true;\n      this.attackWait=rnd(.6,.95);")

# 14. добивание головы было только у биты
s.rep("""    if(this.hp<=0){
      const headFinish=isLucilleAttack(att,a)&&a.zone==='head';
      if(headFinish)Game.explodeHead(this,att,px,py);
      Game.ko(this,att,Object.assign({},a,{noStagger:headFinish||a.noStagger||!mayStagger}));return;
    }""","""    if(this.hp<=0){
      Game.ko(this,att,Object.assign({},a,{noStagger:a.noStagger||!mayStagger}));return;
    }""")

# ------------------------------------------------------------------ 16. волочение трупа и износ
# поза волочения и поза износа живут в combat.ts, здесь только вызовы
s.rep("import { postHitTick, flourishPose } from './combat';",
      "import { postHitTick, flourishPose, dragPose, wearPose, legDynamics } from './combat';")

s.rep("    if(this.flourishT>0)return flourishPose(this);",
      """    if(this.dragBody)return dragPose(this);
    if(this.flourishT>0)return flourishPose(this);""")

s.rep("    let tp=this.targetPose();",
      """    let tp=this.targetPose();
    if(!this.dragBody)tp=wearPose(tp,this);
    if(!this.dragBody)tp=legDynamics(tp,this);""")

# вес в руках: с телом боец идёт медленнее, изношенный — тоже
s.rep("      this.vx+=(c.mx*215-this.vx)*Math.min(1,dt*2.5);",
      """      const loadMul=(this.dragBody?.46:1)*(1-.32*clamp(1-this.hp/Math.max(1,this.maxHp),0,1));
      this.vx+=(c.mx*215*loadMul-this.vx)*Math.min(1,dt*2.5);""")

# хват: обе кисти решаются IK на голени трупа
s.rep("    let R=computeRig(pose,this.x,this.gy,this.y+(this.hoverY||0),this.dir,false);",
      """    let R=computeRig(pose,this.x,this.gy,this.y+(this.hoverY||0),this.dir,false);
    if(this.dragBody&&this.dragBody.rig){
      const B=this.dragBody.rig;
      const near=Math.abs(B.aN.x-this.x)<=Math.abs(B.aF.x-this.x)?B.aN:B.aF;
      const knee=near===B.aN?B.kN:B.kF,up=Math.sign(knee.x-near.x)||1;
      aimArmWorld(R,'N',near.x,near.y-2);
      aimArmWorld(R,'F',near.x+up*10,near.y-9);
      R.cN=R.cF=0;
    }""")

# ------------------------------------------------------------------ 17. бросок через бедро
# новая атака: короткий заход, хват, рывок вверх и полёт тела через себя
s.rep("""  kf:KF([[0,{}],[.11,SWP_A],[.2,SWP_S],[.34,SWP_S],[.62,{}]])}
];""",
"""  kf:KF([[0,{}],[.11,SWP_A],[.2,SWP_S],[.34,SWP_S],[.62,{}]])},
// Бросок. Держится за корпус в упор, дёргает вверх и уводит тело по дуге
// назад через себя. Урон небольшой, но боец уходит в регдолл на полсекунды.
{n:'toss',dur:.78,hs:.2,he:.3,cancel:9,reach:98,dmg:9,zone:'torso',pw:.75,stun:.6,kb:0,
  toss:true,holdT:.2,lift:700,fist:null,lt:.06,lunge:250,y:[40,172],
  kf:KF([[0,{}],
    [.12,P({H:70,tl:26,px:6,hd:12,a1:84,e1:24,c1:0,a2:74,e2:30,c2:0,f1x:26,f2x:-24})],
    [.2,P({H:62,tl:34,px:10,hd:18,a1:96,e1:14,c1:0,a2:88,e2:20,c2:0,f1x:30,f2x:-20})],
    [.34,P({H:80,tl:-18,px:-4,hd:-6,a1:20,e1:60,c1:1,a2:36,e2:70,c2:1,f1x:22,f2x:-26})],
    [.5,P({H:84,tl:2,px:0,a1:40,e1:110,c1:1,a2:24,e2:130,c2:1,f1x:24,f2x:-22})],
    [.78,{}]])}
];""")

# хват: тело поднимают, а не просто сбивают
s.rep("""    Game.hitFX(att,this,a,px,py);
    injure(this,a.zone,a.pw);""",
"""    Game.hitFX(att,this,a,px,py);
    injure(this,a.zone,a.pw);
    if(a.toss&&this.hp>0){this.takeToss(att,a);att.tossGrip=a.holdT+.16;att.tossTarget=this;return;}""")

# сам бросок
s.rep("""  toRagdoll(vx,vy,gentle=false){""",
"""  takeToss(att,a){
    // Тело не «оглушают», а отрывают от пола: сначала рывок вверх, потом
    // (по таймеру в combat.ts) полёт назад через себя.
    this.breakChoke();this.breakAssist();this.boxing=false;
    this.tossBy=att;this.tossT=a.holdT||.2;this.tossDir=att.dir;
    if(this.state==='ragdoll'&&this.rag){this.rag.wake();this.rag.launch(-att.dir*240,520,true);this.tossBy=null;return;}
    this.toRagdoll(0,0,true);
    if(this.rag&&this.rag.p)this.rag.launch(-att.dir*20,(a.lift||700),true);
    if(this.fx)this.fx.puff(this.x,this.gy-60,4,.6);
    Snd.whoosh();
  }
  toRagdoll(vx,vy,gentle=false){""")

# руки держат тело в момент броска
s.rep("""    if(this.dragBody&&this.dragBody.rig){""",
"""    if(this.tossGrip>0&&this.tossTarget&&this.tossTarget.rig){
      const B=this.tossTarget.rig;
      aimArmWorld(R,'N',B.pel.x+B.dir*2,B.pel.y-14);
      aimArmWorld(R,'F',B.sh.x-B.dir*4,B.sh.y+10);
      R.cN=R.cF=0;
    }
    if(this.dragBody&&this.dragBody.rig){""")

# ------------------------------------------------------------------ 18. отскок тела
# ядро знает настоящую скорость удара о пол — отдаём её в игровой слой
s.rep("""          if(vy>2.4&&this.imp<=0)this.impact(p,vy);""",
"""          if(vy>2.4&&this.imp<=0)this.impact(p,vy);
          // Отскок считаем на каждом контакте: скорость берём по тазу, а не по
          // точке — иначе первое касание рукой съедает порог.
          const vyb=this.p.pel.y-this.p.pel.py;
          if(vyb>4.2&&Game.ragBounce)Game.ragBounce(f,vyb,p);""")

# ------------------------------------------------------------------ 19. клинч
# Поза и кисти сцепленных бойцов живут в src/core/clinch.ts: ядро спрашивает
# у игрового слоя позу и точки хвата, а IK делает само.
s.rep("""import { postHitTick, flourishPose, dragPose, wearPose, legDynamics } from './combat';""",
      """import { postHitTick, flourishPose, dragPose, wearPose, legDynamics } from './combat';
import { clinchPose, clinchAim } from './clinch';""")

s.rep("""    if(this.dragBody)return dragPose(this);""",
      """    if(Game.clinch){const cp=clinchPose(this);if(cp)return cp;}
    if(this.dragBody)return dragPose(this);""")

s.rep("""    if(this.tossGrip>0&&this.tossTarget&&this.tossTarget.rig){""",
      """    if(Game.clinch){
      const g=clinchAim(this,R);
      if(g){
        aimArmWorld(R,'N',g.N.x,g.N.y,g.N.up,g.N.bend);
        aimArmWorld(R,'F',g.F.x,g.F.y,g.F.up,g.F.bend);
        R.cN=0;R.cF=1;   // хват раскрытой кистью, вторая рука сжата в защите
      }
    }
    if(this.tossGrip>0&&this.tossTarget&&this.tossTarget.rig){""")

# ------------------------------------------------------------------ 20. способности
# Жест и кисти способности живут в src/core/abilities.ts: ядро спрашивает позу
# и точку-аттачмент, IK тянет кисти к ней. Пока идёт замах, клинч не срабатывает.
s.rep("""import { clinchPose, clinchAim } from './clinch';""",
      """import { clinchPose, clinchAim } from './clinch';
import { abilityPose, abilityAim } from './abilities';""")

s.rep("""    if(Game.clinch){const cp=clinchPose(this);if(cp)return cp;}""",
      """    if(Game.clinch){const cp=clinchPose(this);if(cp)return cp;}
    {const ap=abilityPose(this);if(ap)return ap;}""")

s.rep("""    if(Game.clinch){
      const g=clinchAim(this,R);""",
      """    if(!Game.clinch){
      const g=abilityAim(this,R);
      if(g){
        aimArmWorld(R,'N',g.N.x,g.N.y,g.N.up,g.N.bend);
        aimArmWorld(R,'F',g.F.x,g.F.y,g.F.up,g.F.bend);
        R.cN=0;R.cF=0;   // кулаки: жест держит невидимую точку
      }
    }
    if(Game.clinch){
      const g=clinchAim(this,R);""")

s.L += ['', '/* ============================ EXPORTS ДЛЯ ИГРОВОГО СЛОЯ ============================ */',
        'export { Fighter, FX, areAllies, canSeeFighter, clearPixelLayer, drawDizzyStars,',
        '  drawFighterBody, drawFighterFrontArm, drawFighterHead, drawFighterShadow,',
        '  drawReflectedFighter, fighterStillFalling, newWounds, computeRig, bodyHit, injure };', '']

open(OUT,'w',encoding='utf-8').write('\n'.join(s.L))
print('written', len(s.L), 'lines')
