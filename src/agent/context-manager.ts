/**
 * Context Manager for Conversation Memory
 * Tracks user preferences, search history, and provides adaptive suggestions
 */

export interface UserPreferences {
  budget?: {
    min?: number;
    max?: number;
    lastUpdated: Date;
  };
  brands?: string[];
  features?: string[];
  location?: string;
  preferredStores?: string[];
}

export interface SearchHistoryEntry {
  query: string;
  timestamp: Date;
  resultCount: number;
  category?: string;
}

export interface ContextState {
  preferences: UserPreferences;
  searchHistory: SearchHistoryEntry[];
  lastInteraction: Date;
}

export interface ContextConfig {
  maxSearchHistory: number;
  maxBrands: number;
  maxFeatures: number;
  memoryEnabled: boolean;
}

const DEFAULT_CONFIG: ContextConfig = {
  maxSearchHistory: 5,
  maxBrands: 3,
  maxFeatures: 3,
  memoryEnabled: true,
};

export class ContextManager {
  private state: ContextState;
  private config: ContextConfig;

  constructor(config: Partial<ContextConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.state = {
      preferences: {},
      searchHistory: [],
      lastInteraction: new Date(),
    };
  }

  /**
   * Update budget preferences from user query or explicit setting
   */
  updateBudget(min?: number, max?: number): void {
    if (!this.config.memoryEnabled) return;

    if (min !== undefined || max !== undefined) {
      this.state.preferences.budget = {
        min,
        max,
        lastUpdated: new Date(),
      };
    }
  }

  /**
   * Extract and store brand preferences
   */
  addBrand(brand: string): void {
    if (!this.config.memoryEnabled) return;

    if (!this.state.preferences.brands) {
      this.state.preferences.brands = [];
    }

    // Normalize brand name
    const normalizedBrand = brand.toLowerCase().trim();

    // Add if not already present
    if (!this.state.preferences.brands.some(b => b.toLowerCase() === normalizedBrand)) {
      this.state.preferences.brands.unshift(brand);

      // Limit to maxBrands
      if (this.state.preferences.brands.length > this.config.maxBrands) {
        this.state.preferences.brands = this.state.preferences.brands.slice(0, this.config.maxBrands);
      }
    }
  }

  /**
   * Extract and store feature preferences (e.g., "gaming", "lightweight", "long battery")
   */
  addFeature(feature: string): void {
    if (!this.config.memoryEnabled) return;

    if (!this.state.preferences.features) {
      this.state.preferences.features = [];
    }

    // Normalize feature
    const normalizedFeature = feature.toLowerCase().trim();

    // Add if not already present
    if (!this.state.preferences.features.some(f => f.toLowerCase() === normalizedFeature)) {
      this.state.preferences.features.unshift(feature);

      // Limit to maxFeatures
      if (this.state.preferences.features.length > this.config.maxFeatures) {
        this.state.preferences.features = this.state.preferences.features.slice(0, this.config.maxFeatures);
      }
    }
  }

  /**
   * Update location preference
   */
  updateLocation(location: string): void {
    if (!this.config.memoryEnabled) return;
    this.state.preferences.location = location;
  }

  /**
   * Add preferred store
   */
  addPreferredStore(store: string): void {
    if (!this.config.memoryEnabled) return;

    if (!this.state.preferences.preferredStores) {
      this.state.preferences.preferredStores = [];
    }

    const normalizedStore = store.toLowerCase().trim();
    if (!this.state.preferences.preferredStores.some(s => s.toLowerCase() === normalizedStore)) {
      this.state.preferences.preferredStores.push(store);
    }
  }

  /**
   * Record a search in history
   */
  addSearchHistory(query: string, resultCount: number, category?: string): void {
    if (!this.config.memoryEnabled) return;

    this.state.searchHistory.unshift({
      query,
      timestamp: new Date(),
      resultCount,
      category,
    });

    // Limit history size
    if (this.state.searchHistory.length > this.config.maxSearchHistory) {
      this.state.searchHistory = this.state.searchHistory.slice(0, this.config.maxSearchHistory);
    }

    this.state.lastInteraction = new Date();
  }

  /**
   * Get current preferences
   */
  getPreferences(): UserPreferences {
    return { ...this.state.preferences };
  }

  /**
   * Get search history
   */
  getSearchHistory(): SearchHistoryEntry[] {
    return [...this.state.searchHistory];
  }

  /**
   * Check if user has expressed budget preferences
   */
  hasBudgetPreference(): boolean {
    return this.state.preferences.budget !== undefined;
  }

  /**
   * Get budget preference if available
   */
  getBudget(): { min?: number; max?: number } | null {
    if (!this.state.preferences.budget) return null;
    return {
      min: this.state.preferences.budget.min,
      max: this.state.preferences.budget.max,
    };
  }

  /**
   * Generate adaptive follow-up suggestions based on context
   */
  generateSuggestions(): string[] {
    const suggestions: string[] = [];

    // Budget-based suggestions
    if (this.state.preferences.budget) {
      const { min, max } = this.state.preferences.budget;
      if (max && max < 50000) {
        suggestions.push(`💡 Consider increasing budget to ₹${(max * 1.2).toLocaleString('en-IN')} for more options`);
      }
    }

    // Brand-based suggestions
    if (this.state.preferences.brands && this.state.preferences.brands.length > 0) {
      suggestions.push(`🏷️  You've shown interest in: ${this.state.preferences.brands.join(', ')}`);
    }

    // Search history patterns
    if (this.state.searchHistory.length >= 2) {
      const recentCategories = this.state.searchHistory
        .filter(h => h.category)
        .map(h => h.category)
        .slice(0, 2);

      if (recentCategories.length > 0) {
        suggestions.push(`📊 Recent searches: ${recentCategories.join(', ')}`);
      }
    }

    // Low result warning
    const recentLowResults = this.state.searchHistory
      .slice(0, 2)
      .filter(h => h.resultCount < 3);

    if (recentLowResults.length >= 2) {
      suggestions.push(`⚠️  Recent searches had few results - try broader queries`);
    }

    return suggestions;
  }

  /**
   * Extract preferences from user message
   */
  extractFromMessage(message: string): void {
    if (!this.config.memoryEnabled) return;

    const lowerMessage = message.toLowerCase();

    // Extract budget mentions
    const budgetPatterns = [
      /under\s+₹?(\d+(?:,\d+)*)/i,
      /below\s+₹?(\d+(?:,\d+)*)/i,
      /₹?(\d+(?:,\d+)*)\s*-\s*₹?(\d+(?:,\d+)*)/i,
      /budget\s+₹?(\d+(?:,\d+)*)/i,
    ];

    for (const pattern of budgetPatterns) {
      const match = message.match(pattern);
      if (match) {
        if (pattern.source.includes('-')) {
          // Range pattern
          const min = parseInt(match[1].replace(/,/g, ''));
          const max = parseInt(match[2].replace(/,/g, ''));
          this.updateBudget(min, max);
        } else {
          // Single value (max budget)
          const max = parseInt(match[1].replace(/,/g, ''));
          this.updateBudget(undefined, max);
        }
        break;
      }
    }

    // Extract common brand names
    const brands = [
      'Apple', 'Samsung', 'OnePlus', 'Xiaomi', 'Realme', 'Oppo', 'Vivo',
      'Dell', 'HP', 'Lenovo', 'Asus', 'Acer', 'MSI',
      'Sony', 'LG', 'JBL', 'Bose', 'Boat'
    ];

    for (const brand of brands) {
      if (lowerMessage.includes(brand.toLowerCase())) {
        this.addBrand(brand);
      }
    }

    // Extract features
    const features = [
      'gaming', 'lightweight', 'portable', 'long battery', 'fast charging',
      '5g', 'waterproof', 'wireless', 'noise cancelling', 'touchscreen'
    ];

    for (const feature of features) {
      if (lowerMessage.includes(feature)) {
        this.addFeature(feature);
      }
    }

    // Extract location mentions
    const cities = ['Mumbai', 'Delhi', 'Bangalore', 'Bengaluru', 'Chennai', 'Hyderabad', 'Pune', 'Kolkata'];
    for (const city of cities) {
      if (lowerMessage.includes(city.toLowerCase())) {
        this.updateLocation(city);
        break;
      }
    }
  }

  /**
   * Reset all context (opt-out)
   */
  reset(): void {
    this.state = {
      preferences: {},
      searchHistory: [],
      lastInteraction: new Date(),
    };
  }

  /**
   * Enable/disable memory
   */
  setMemoryEnabled(enabled: boolean): void {
    this.config.memoryEnabled = enabled;
    if (!enabled) {
      this.reset();
    }
  }

  /**
   * Get full context state for debugging
   */
  getState(): ContextState {
    return {
      preferences: { ...this.state.preferences },
      searchHistory: [...this.state.searchHistory],
      lastInteraction: this.state.lastInteraction,
    };
  }

  /**
   * Check if context has any meaningful data
   */
  hasContext(): boolean {
    return (
      Object.keys(this.state.preferences).length > 0 ||
      this.state.searchHistory.length > 0
    );
  }
}
