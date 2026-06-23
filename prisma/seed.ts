import 'dotenv/config';
import { PrismaClient } from '../generated/prisma/client';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';

const adapter = new PrismaBetterSqlite3({ url: process.env.DATABASE_URL! });
const prisma = new PrismaClient({ adapter });

async function main() {
  await prisma.product.deleteMany();

  await prisma.product.createMany({
    data: [
      {
        name: 'Notebook Pro',
        slug: 'notebook-pro',
        description: 'High-performance laptop',
        price: 4999.99,
      },
      {
        name: 'Mouse Wireless',
        slug: 'mouse-wireless',
        description: 'Ergonomic wireless mouse',
        price: 149.9,
      },
      {
        name: 'Mechanical Keyboard',
        slug: 'mechanical-keyboard',
        description: 'Mechanical keyboard RGB',
        price: 399.9,
      },
      {
        name: '4K Monitor',
        slug: '4k-monitor',
        description: '27" 4K UHD display',
        price: 2199.9,
      },
      {
        name: 'Gaming Headset',
        slug: 'gaming-headset',
        description: 'Surround sound headset',
        price: 299.9,
      },
      {
        name: 'HD Webcam',
        slug: 'hd-webcam',
        description: '1080p webcam with mic',
        price: 199.9,
      },
      {
        name: 'SSD 1TB',
        slug: 'ssd-1tb',
        description: 'NVMe SSD 1TB',
        price: 499.9,
      },
      {
        name: 'USB-C Hub',
        slug: 'usb-c-hub',
        description: '7-in-1 USB-C hub',
        price: 129.9,
      },
      {
        name: 'Gaming Chair',
        slug: 'gaming-chair',
        description: 'Ergonomic gaming chair',
        price: 1299.9,
      },
      {
        name: 'XL Mousepad',
        slug: 'xl-mousepad',
        description: 'Extra large desk mousepad',
        price: 89.9,
      },
    ],
  });

  console.log('Seed completed: 10 products created.');
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
