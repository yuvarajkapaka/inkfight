/**
 * Practice sandbox: a dummy fighter holding whatever you drew, a training
 * dummy and a hanging bag to hit. Physics advances in fixed steps; the frame
 * loop only renders.
 *
 * Controls: A/D or ←/→ move, W/↑/Space jump, the mouse aims the weapon,
 * R resets, ` toggles the physics debug overlay.
 */
import * as Phaser from 'phaser';
import type { Point } from '../../drawing/types';
import { FIGHTER, FIXED_STEP_MS } from '../../config/physics';
import { ARCHETYPE_INFO } from '../../config/archetypes';
import { createFighterBody, moveFighter } from '../../physics/fighterBody';
import { FixedStepper } from '../../physics/fixedStep';
import { computeImpact } from '../../physics/impact';
import { TARGET_FILTER, type Body, type Composite, type MatterLib } from '../../physics/matter';
import { gripPosition } from '../../physics/weaponBody';
import type { WeaponPlan } from '../../physics/weaponPlan';
import { weaponStats, type WeaponStats } from '../../physics/weaponStats';
import { Wield, wrapAngle } from '../../physics/wield';
import { drawPaper, drawPhysicsDebug, drawWeapon, inkLine, PALETTE } from '../render/ink';
import type { SandboxBridge, SandboxCommands } from '../bridge';

export const VIEW = { width: 960, height: 540 } as const;
const FLOOR_Y = 480;
const FIGHTER_START = { x: 220, y: FLOOR_Y - FIGHTER.height / 2 } as const;
const FIGHTER_GROUP = -1;
/** A target can't be hit again by the same swing for this long. */
const HIT_COOLDOWN_STEPS = 9;

interface Target {
  readonly name: string;
  readonly body: Body;
  readonly home: Point;
  lastHitStep: number;
}

/** The fields of a Matter collision pair we use (Phaser's typings omit some). */
interface ContactPair {
  readonly bodyA: Body & { readonly parent?: Body };
  readonly bodyB: Body & { readonly parent?: Body };
  readonly collision: { readonly normal: Point; readonly supports: ReadonlyArray<Point | undefined> };
}

const outlineOf = (body: Body): Point[] => (body.vertices ?? []).map((v) => ({ x: v.x, y: v.y }));

export interface SandboxSceneData {
  readonly bridge: SandboxBridge;
  /** Camera zoom = canvas pixels per world pixel. */
  readonly zoom: number;
}

export class SandboxScene extends Phaser.Scene implements SandboxCommands {
  static readonly KEY = 'sandbox';

  private bridge!: SandboxBridge;
  private zoom = 1;
  private M!: MatterLib;
  private world!: Composite;
  private readonly stepper = new FixedStepper(FIXED_STEP_MS);
  private step = 0;

  private fighter!: Body;
  private facing: 1 | -1 = 1;
  private handX: number = FIGHTER.hand.x;
  private wield: Wield | null = null;
  private plan: WeaponPlan | null = null;
  private stats: WeaponStats | null = null;
  private readonly targets: Target[] = [];

  private keys!: { left: Phaser.Input.Keyboard.Key[]; right: Phaser.Input.Keyboard.Key[] };
  private jumpQueued = false;
  private aimPoint: Point = { x: 600, y: 300 };

  private ink!: Phaser.GameObjects.Graphics;
  private debugGfx!: Phaser.GameObjects.Graphics;
  private debugText!: Phaser.GameObjects.Text;
  private showDebug = false;
  private reducedMotion = false;

  constructor() {
    super(SandboxScene.KEY);
  }

  init(data: SandboxSceneData): void {
    this.bridge = data.bridge;
    this.zoom = data.zoom;
  }

  create(): void {
    const m = this.matter;
    this.M = { Body: m.body, Bodies: m.bodies, Constraint: m.constraint, Composite: m.composite };
    this.world = m.world.localWorld as unknown as Composite;
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    this.cameras.main.setZoom(this.zoom).centerOn(VIEW.width / 2, VIEW.height / 2);

    drawPaper(this.add.graphics(), VIEW.width, VIEW.height);
    this.drawScenery();
    this.ink = this.add.graphics();
    this.debugGfx = this.add.graphics();
    this.debugText = this.add
      .text(76, 12, '', { fontFamily: 'Nunito, sans-serif', fontSize: '12px', color: '#1D3557', backgroundColor: '#F5F0E6cc' })
      .setVisible(false);

    this.buildWorld();
    this.bindInput();
    m.world.on('collisionstart', (event: { pairs: ContactPair[] }) => this.onCollisionStart(event.pairs));

    this.bridge.attach(this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.bridge.detach());
  }

  // --- Commands from React -------------------------------------------------

  equip(plan: WeaponPlan | null): void {
    this.wield?.destroy(this.M, this.world);
    this.wield = null;
    this.plan = plan;
    this.stats = plan ? weaponStats(plan) : null;
    if (!plan) return;
    this.wield = Wield.equip(this.M, this.world, this.fighter, plan, this.hand(), this.aimAngleFrom(this.handWorld()), FIGHTER_GROUP);
  }

  reset(): void {
    const { Body } = this.M;
    Body.setPosition(this.fighter, FIGHTER_START);
    Body.setVelocity(this.fighter, { x: 0, y: 0 });
    for (const t of this.targets) {
      Body.setPosition(t.body, t.home);
      Body.setAngle(t.body, 0);
      Body.setVelocity(t.body, { x: 0, y: 0 });
      Body.setAngularVelocity(t.body, 0);
    }
    this.equip(this.plan);
  }

  // --- Loop ----------------------------------------------------------------

  override update(_time: number, delta: number): void {
    this.stepper.advance(delta, () => this.fixedStep());
    this.render();
  }

  private fixedStep(): void {
    const down = (keys: Phaser.Input.Keyboard.Key[]) => keys.some((k) => k.isDown);
    const grounded = this.fighter.position.y + FIGHTER.height / 2 >= FLOOR_Y - 1.5 && this.fighter.velocity.y > -0.5;
    moveFighter(this.M, this.fighter, {
      x: (down(this.keys.right) ? 1 : 0) - (down(this.keys.left) ? 1 : 0),
      jump: this.jumpQueued,
      grounded,
    });
    this.jumpQueued = false;

    // Face the mouse; the hand slides across rather than teleporting.
    this.facing = this.aimPoint.x >= this.fighter.position.x ? 1 : -1;
    this.handX += (this.facing * FIGHTER.hand.x - this.handX) * 0.25;
    if (this.wield) {
      this.wield.setHand(this.hand());
      this.wield.aim(this.aimAngleFrom(gripPosition(this.wield.weapon)));
    }

    this.matter.world.step(FIXED_STEP_MS);
    this.step++;
  }

  private onCollisionStart(pairs: readonly ContactPair[]): void {
    if (!this.wield || !this.stats) return;
    const weaponBodies = this.wield.weapon.bodies;
    for (const pair of pairs) {
      const a = pair.bodyA.parent ?? pair.bodyA;
      const b = pair.bodyB.parent ?? pair.bodyB;
      const weapon = weaponBodies.includes(a) ? a : weaponBodies.includes(b) ? b : null;
      const target = this.targets.find((t) => t.body === a || t.body === b);
      if (!weapon || !target || this.step - target.lastHitStep < HIT_COOLDOWN_STEPS) continue;

      const collision = pair.collision;
      const contact = collision.supports[0] ?? {
        x: (weapon.position.x + target.body.position.x) / 2,
        y: (weapon.position.y + target.body.position.y) / 2,
      };
      const impact = computeImpact({
        weapon,
        target: target.body,
        contact,
        normal: collision.normal,
        stepMs: FIXED_STEP_MS,
        multiplier: this.stats.damage,
      });
      if (impact.damage < 0.5) continue;
      target.lastHitStep = this.step;
      this.popDamage(contact, impact.damage);
      this.bridge.reportHit({ ...impact, target: target.name });
    }
  }

  // --- World ---------------------------------------------------------------

  private buildWorld(): void {
    const { Bodies, Body, Composite, Constraint } = this.M;
    const wall = (x: number, y: number, w: number, h: number) =>
      Composite.add(this.world, Bodies.rectangle(x, y, w, h, { isStatic: true, friction: 0.8, label: 'scenery' }));
    wall(VIEW.width / 2, FLOOR_Y + 40, VIEW.width * 3, 80);
    wall(-40, VIEW.height / 2, 80, VIEW.height * 3);
    wall(VIEW.width + 40, VIEW.height / 2, 80, VIEW.height * 3);
    wall(VIEW.width / 2, -40, VIEW.width * 3, 80);

    this.fighter = createFighterBody(this.M, this.world, FIGHTER_START.x, FIGHTER_START.y, FIGHTER_GROUP);

    // A training dummy on a pivot at its base, held upright by a soft spring.
    const dummyHome = { x: 760, y: FLOOR_Y - 63 };
    const dummy = Bodies.rectangle(dummyHome.x, dummyHome.y, 44, 110, {
      chamfer: { radius: 20 },
      collisionFilter: { ...TARGET_FILTER },
      frictionAir: 0.03,
      label: 'target:dummy',
    });
    Body.setMass(dummy, 8);
    Composite.add(this.world, dummy);
    Composite.add(this.world, Constraint.create({ pointA: { x: dummyHome.x, y: FLOOR_Y - 8 }, bodyB: dummy, pointB: { x: 0, y: 55 }, length: 0, stiffness: 1 }));
    Composite.add(
      this.world,
      Constraint.create({ pointA: { x: dummyHome.x, y: FLOOR_Y - 300 }, bodyB: dummy, pointB: { x: 0, y: -55 }, stiffness: 0.006, damping: 0.04 }),
    );

    // A punching bag on a rope.
    const bagHome = { x: 530, y: 215 };
    const bag = Bodies.rectangle(bagHome.x, bagHome.y, 48, 96, {
      chamfer: { radius: 20 },
      collisionFilter: { ...TARGET_FILTER },
      frictionAir: 0.01,
      label: 'target:bag',
    });
    Body.setMass(bag, 6);
    Composite.add(this.world, bag);
    Composite.add(this.world, Constraint.create({ pointA: { x: bagHome.x, y: 40 }, bodyB: bag, pointB: { x: 0, y: -48 }, stiffness: 0.9, damping: 0.02 }));

    this.targets.push({ name: 'dummy', body: dummy, home: dummyHome, lastHitStep: -Infinity });
    this.targets.push({ name: 'bag', body: bag, home: bagHome, lastHitStep: -Infinity });
  }

  private bindInput(): void {
    const kb = this.input.keyboard!;
    const K = Phaser.Input.Keyboard.KeyCodes;
    this.keys = {
      left: [kb.addKey(K.A), kb.addKey(K.LEFT)],
      right: [kb.addKey(K.D), kb.addKey(K.RIGHT)],
    };
    for (const code of [K.W, K.UP, K.SPACE]) kb.addKey(code).on('down', () => (this.jumpQueued = true));
    kb.addKey(K.R).on('down', () => this.reset());
    kb.addKey(K.BACKTICK).on('down', () => this.toggleDebug());
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => (this.aimPoint = { x: p.worldX, y: p.worldY }));
  }

  private toggleDebug(): void {
    this.showDebug = !this.showDebug;
    this.debugText.setVisible(this.showDebug);
    if (!this.showDebug) this.debugGfx.clear();
  }

  private hand(): Point {
    return { x: this.handX, y: FIGHTER.hand.y };
  }

  private handWorld(): Point {
    return { x: this.fighter.position.x + this.handX, y: this.fighter.position.y + FIGHTER.hand.y };
  }

  private aimAngleFrom(p: Point): number {
    return Math.atan2(this.aimPoint.y - p.y, this.aimPoint.x - p.x);
  }

  // --- Rendering -----------------------------------------------------------

  private drawScenery(): void {
    const g = this.add.graphics();
    inkLine(g, [{ x: 0, y: FLOOR_Y }, { x: VIEW.width, y: FLOOR_Y }], 3, PALETTE.pencil, 0.9);
    g.lineStyle(1, PALETTE.pencil, 0.35);
    for (let x = 10; x < VIEW.width; x += 18) g.lineBetween(x, FLOOR_Y + 4, x - 12, FLOOR_Y + 22);
    // Bag hook and dummy base.
    g.fillStyle(PALETTE.pencil, 0.8);
    g.fillCircle(530, 40, 4);
    g.fillRect(760 - 30, FLOOR_Y - 8, 60, 8);
  }

  private render(): void {
    const g = this.ink;
    g.clear();

    // Targets.
    for (const t of this.targets) {
      const outline = outlineOf(t.body);
      g.fillStyle(0xffffff, 0.5);
      g.fillPoints(outline, true);
      inkLine(g, outline, 2.5, PALETTE.pencil, 0.9, true);
      g.lineStyle(2, PALETTE.p2, 0.6);
      g.strokeCircle(t.body.position.x, t.body.position.y, 12);
      g.strokeCircle(t.body.position.x, t.body.position.y, 4);
    }
    const bag = this.targets.find((t) => t.name === 'bag')!.body;
    const top = { x: bag.position.x + Math.sin(bag.angle) * 48, y: bag.position.y - Math.cos(bag.angle) * 48 };
    inkLine(g, [{ x: 530, y: 40 }, top], 2, PALETTE.pencil, 0.8);

    // Fighter: a stand-in until step 4's ink-brush characters.
    const f = this.fighter;
    const body = outlineOf(f);
    g.fillStyle(PALETTE.paper, 1);
    g.fillPoints(body, true);
    inkLine(g, body, 3, PALETTE.p1, 1, true);
    const eye = { x: f.position.x + this.facing * 7, y: f.position.y - 28 };
    g.fillStyle(PALETTE.p1, 1);
    g.fillCircle(eye.x, eye.y, 2.5);
    g.fillCircle(eye.x + this.facing * 8, eye.y, 2.5);

    if (this.wield) {
      // The arm reaches to wherever the grip actually is, so a joint that
      // stretches under a hard swing never shows a gap.
      const shoulder = { x: f.position.x + this.facing * 4, y: f.position.y - 14 };
      inkLine(g, [shoulder, gripPosition(this.wield.weapon)], 4, PALETTE.p1);
      drawWeapon(g, this.wield.weapon, PALETTE.p1);
    }

    if (this.showDebug) this.renderDebug();
  }

  private renderDebug(): void {
    const g = this.debugGfx;
    g.clear();
    drawPhysicsDebug(g, this.world.bodies, this.world.constraints);
    const lines = [`fixed step ${FIXED_STEP_MS.toFixed(2)} ms · step ${this.step}`];
    if (this.wield && this.stats && this.plan) {
      const grip = gripPosition(this.wield.weapon);
      const target = this.aimAngleFrom(grip);
      g.lineStyle(1, PALETTE.p2, 0.8);
      g.strokeCircle(grip.x, grip.y, 5);
      g.lineBetween(grip.x, grip.y, grip.x + Math.cos(this.wield.forwardAngle) * 40, grip.y + Math.sin(this.wield.forwardAngle) * 40);
      const held = this.wield.held;
      lines.push(
        `${ARCHETYPE_INFO[this.plan.archetype].name} · confidence ${(this.plan.confidence * 100).toFixed(0)}% · quality ×${this.stats.quality.toFixed(2)}`,
        `bodies ${this.wield.weapon.bodies.length} · joints ${this.wield.weapon.joints.length} · mass ${this.stats.mass.toFixed(2)}`,
        `held: inertia ${held.inertia.toFixed(0)} · swing inertia @grip ${this.stats.swingInertia.toFixed(0)}`,
        `aim error ${((Math.abs(wrapAngle(target - this.wield.forwardAngle)) * 180) / Math.PI).toFixed(0)}°`,
      );
    }
    this.debugText.setText(lines.join('\n'));
  }

  private popDamage(at: Point, damage: number): void {
    const text = this.add
      .text(at.x, at.y - 8, String(Math.max(1, Math.round(damage))), {
        fontFamily: '"Permanent Marker", cursive',
        fontSize: `${Math.round(18 + Math.min(damage, 40) * 0.8)}px`,
        color: '#E63946',
      })
      .setOrigin(0.5)
      .setRotation((Math.random() - 0.5) * 0.4);
    this.tweens.add({
      targets: text,
      y: at.y - (this.reducedMotion ? 20 : 50),
      alpha: 0,
      duration: 800,
      ease: 'Cubic.easeOut',
      onComplete: () => text.destroy(),
    });
    if (!this.reducedMotion && damage > 8) this.cameras.main.shake(90, Math.min(0.012, damage / 2500));
  }
}
