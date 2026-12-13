import { PrismaClient, ProjectDomain, WorkspaceRole } from '@prisma/client';
import { hashPassword } from '../src/modules/auth/password.util';

const prisma = new PrismaClient();

async function main() {
  const email = (process.env.SEED_ADMIN_EMAIL || 'architect@chainreaction.local').trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD?.trim();

  if (!password || password.length < 10 || password.startsWith('CHANGE_ME')) {
    throw new Error(
      'Set SEED_ADMIN_PASSWORD (at least 10 characters) in your environment before running prisma:seed.'
    );
  }

  const passwordHash = await hashPassword(password);

  const adminUser = await prisma.user.upsert({
    where: { email },
    update: {},
    create: {
      email,
      displayName: 'Lead Systems Architect',
      passwordHash,
      avatarColor: '#6366F1',
    },
  });

  const workspace = await prisma.workspace.upsert({
    where: { slug: 'core-reliability' },
    update: {},
    create: {
      name: 'Core Reliability Engineering',
      slug: 'core-reliability',
      description: 'Primary architecture workspace for cascading failure resilience modeling.',
      members: {
        create: {
          userId: adminUser.id,
          role: WorkspaceRole.OWNER,
        },
      },
    },
  });

  const existingProjects = await prisma.project.count({
    where: { workspaceId: workspace.id },
  });

  if (existingProjects === 0) {
    const project = await prisma.project.create({
      data: {
        workspaceId: workspace.id,
        createdById: adminUser.id,
        name: 'Global E-Commerce Checkout Platform',
        description: 'Production payment and order fulfillment dependency topology.',
        domain: ProjectDomain.SOFTWARE,
        version: 1,
      },
    });

    const dbPrimary = await prisma.node.create({
      data: {
        projectId: project.id,
        clientKey: 'node_db_primary',
        label: 'Primary Orders PostgreSQL',
        category: 'database',
        health: 'healthy',
        criticality: 'critical',
        criticalityScore: 5,
        description: 'Authoritative relational ledger for orders and payment states.',
        failureProbability: 3,
        recoveryTimeMinutes: 45,
        operationalCostPerHour: 3200,
        positionX: 80,
        positionY: 160,
        region: 'us-east-1',
        tags: ['tier-0', 'stateful'],
      },
    });

    const redisCache = await prisma.node.create({
      data: {
        projectId: project.id,
        clientKey: 'node_redis_cache',
        label: 'Session & Inventory Cache',
        category: 'cache',
        health: 'healthy',
        criticality: 'high',
        criticalityScore: 4,
        description: 'Low-latency Redis cluster serving cart state and stock counters.',
        failureProbability: 6,
        recoveryTimeMinutes: 15,
        operationalCostPerHour: 900,
        positionX: 80,
        positionY: 320,
        region: 'us-east-1',
        tags: ['redis', 'tier-1'],
      },
    });

    const checkoutApi = await prisma.node.create({
      data: {
        projectId: project.id,
        clientKey: 'node_checkout_api',
        label: 'Checkout Orchestrator API',
        category: 'api-service',
        health: 'healthy',
        criticality: 'critical',
        criticalityScore: 5,
        description: 'Coordinates pricing, inventory reservation, and payment authorization.',
        failureProbability: 4,
        recoveryTimeMinutes: 20,
        operationalCostPerHour: 4500,
        positionX: 400,
        positionY: 220,
        region: 'us-east-1',
        tags: ['tier-0', 'stateless'],
      },
    });

    const paymentGw = await prisma.node.create({
      data: {
        projectId: project.id,
        clientKey: 'node_payment_gw',
        label: 'Stripe Payment Gateway',
        category: 'payment-gateway',
        health: 'healthy',
        criticality: 'critical',
        criticalityScore: 5,
        description: 'External card authorization and settlement provider.',
        failureProbability: 2,
        recoveryTimeMinutes: 30,
        operationalCostPerHour: 5000,
        positionX: 400,
        positionY: 60,
        region: 'global',
        tags: ['pci', 'external'],
      },
    });

    const storefront = await prisma.node.create({
      data: {
        projectId: project.id,
        clientKey: 'node_storefront',
        label: 'Web Storefront Edge',
        category: 'cloud-service',
        health: 'healthy',
        criticality: 'high',
        criticalityScore: 4,
        description: 'Customer-facing storefront and checkout web experience.',
        failureProbability: 2,
        recoveryTimeMinutes: 10,
        operationalCostPerHour: 2800,
        positionX: 720,
        positionY: 220,
        region: 'global',
        tags: ['edge', 'customer-facing'],
      },
    });

    await prisma.edge.createMany({
      data: [
        {
          projectId: project.id,
          clientKey: 'edge_db_checkout',
          sourceNodeId: dbPrimary.id,
          targetNodeId: checkoutApi.id,
          label: 'Order Persistence',
          dependencyType: 'data',
          strength: 'critical',
          strengthScore: 5,
          propagationProbability: 95,
          propagationDelayMinutes: 1,
          required: true,
        },
        {
          projectId: project.id,
          clientKey: 'edge_cache_checkout',
          sourceNodeId: redisCache.id,
          targetNodeId: checkoutApi.id,
          label: 'Cart Cache Read',
          dependencyType: 'sync',
          strength: 'medium',
          strengthScore: 3,
          propagationProbability: 55,
          propagationDelayMinutes: 2,
          required: false,
        },
        {
          projectId: project.id,
          clientKey: 'edge_pay_checkout',
          sourceNodeId: paymentGw.id,
          targetNodeId: checkoutApi.id,
          label: 'Card Authorization',
          dependencyType: 'sync',
          strength: 'critical',
          strengthScore: 5,
          propagationProbability: 90,
          propagationDelayMinutes: 1,
          required: true,
        },
        {
          projectId: project.id,
          clientKey: 'edge_checkout_web',
          sourceNodeId: checkoutApi.id,
          targetNodeId: storefront.id,
          label: 'Checkout API Calls',
          dependencyType: 'sync',
          strength: 'critical',
          strengthScore: 5,
          propagationProbability: 92,
          propagationDelayMinutes: 1,
          required: true,
        },
      ],
    });

    await prisma.scenario.create({
      data: {
        projectId: project.id,
        createdById: adminUser.id,
        name: 'Primary Database Failover Outage',
        description: 'Simulates sudden failure of Primary Orders PostgreSQL in us-east-1.',
        triggerNodeIds: ['node_db_primary'],
        severity: 1.0,
        seed: 42,
      },
    });

    await prisma.activityLog.create({
      data: {
        workspaceId: workspace.id,
        projectId: project.id,
        actorUserId: adminUser.id,
        action: 'project_created',
        projectName: project.name,
        details: 'Seeded initial E-Commerce Checkout topology (5 nodes, 4 edges).',
      },
    });
  }

  console.log(`Seed complete for workspace "${workspace.name}" (${adminUser.email}).`);
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
