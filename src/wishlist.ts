import { promises as fs } from 'fs';
import path from 'path';

export interface WishlistItem {
  name: string;
  link: string;
  currentPrice: string;
  desiredPrice: string;
  rating?: string;
  source: string;
  dateAdded: string;
}

const WISHLIST_FILE = path.join(process.cwd(), 'wishlist.csv');

/**
 * Initialize wishlist CSV file with headers if it doesn't exist
 */
async function initWishlist() {
  try {
    await fs.access(WISHLIST_FILE);
  } catch {
    // File doesn't exist, create it with headers
    const headers = 'Name,Link,Current Price,Desired Price,Rating,Source,Date Added\n';
    await fs.writeFile(WISHLIST_FILE, headers, 'utf-8');
  }
}

/**
 * Add a product to the wishlist CSV
 */
export async function addToWishlist(item: WishlistItem): Promise<void> {
  await initWishlist();
  
  // Escape CSV fields (handle commas, quotes, newlines)
  const escapeCsv = (field: string) => {
    if (!field) return '""';
    const needsQuotes = field.includes(',') || field.includes('"') || field.includes('\n');
    if (needsQuotes) {
      return `"${field.replace(/"/g, '""')}"`;
    }
    return field;
  };
  
  const row = [
    escapeCsv(item.name),
    escapeCsv(item.link),
    escapeCsv(item.currentPrice),
    escapeCsv(item.desiredPrice),
    escapeCsv(item.rating || 'N/A'),
    escapeCsv(item.source),
    escapeCsv(item.dateAdded),
  ].join(',') + '\n';
  
  await fs.appendFile(WISHLIST_FILE, row, 'utf-8');
}

/**
 * Read all wishlist items
 */
export async function getWishlist(): Promise<WishlistItem[]> {
  try {
    await initWishlist();
    const content = await fs.readFile(WISHLIST_FILE, 'utf-8');
    const lines = content.trim().split('\n').slice(1); // Skip header
    
    return lines.filter(line => line.trim()).map(line => {
      // Simple CSV parsing (handles basic quoted fields)
      const parts: string[] = [];
      let current = '';
      let inQuotes = false;
      
      for (let i = 0; i < line.length; i++) {
        const char = line[i];
        if (char === '"') {
          inQuotes = !inQuotes;
        } else if (char === ',' && !inQuotes) {
          parts.push(current.trim());
          current = '';
        } else {
          current += char;
        }
      }
      parts.push(current.trim());
      
      return {
        name: parts[0]?.replace(/^"|"$/g, '') || '',
        link: parts[1]?.replace(/^"|"$/g, '') || '',
        currentPrice: parts[2]?.replace(/^"|"$/g, '') || '',
        desiredPrice: parts[3]?.replace(/^"|"$/g, '') || '',
        rating: parts[4]?.replace(/^"|"$/g, ''),
        source: parts[5]?.replace(/^"|"$/g, '') || '',
        dateAdded: parts[6]?.replace(/^"|"$/g, '') || '',
      };
    });
  } catch (error) {
    console.error('Error reading wishlist:', error);
    return [];
  }
}

/**
 * Display wishlist in console
 */
export async function displayWishlist(): Promise<void> {
  const items = await getWishlist();
  
  if (items.length === 0) {
    console.log('\n📋 Your wishlist is empty.\n');
    return;
  }
  
  console.log('\n' + '='.repeat(120));
  console.log(`💝 YOUR WISHLIST (${items.length} items)`);
  console.log('='.repeat(120));
  console.log();
  
  items.forEach((item, idx) => {
    console.log(`${idx + 1}. ${item.name}`);
    console.log(`   💵 Current: ${item.currentPrice} | 🎯 Target: ${item.desiredPrice}`);
    if (item.rating && item.rating !== 'N/A') {
      console.log(`   ⭐ Rating: ${item.rating}`);
    }
    console.log(`   🏪 Source: ${item.source}`);
    console.log(`   📅 Added: ${item.dateAdded}`);
    console.log(`   🔗 Link: ${item.link}`);
    console.log();
  });
  
  console.log('='.repeat(120));
  console.log(`📁 Saved to: ${WISHLIST_FILE}`);
  console.log('='.repeat(120));
  console.log();
}
