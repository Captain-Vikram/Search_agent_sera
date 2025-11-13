import { describe, it, expect, beforeEach } from 'vitest';
import { ContextManager } from '../../src/agent/context-manager.js';

describe('ContextManager', () => {
  let context: ContextManager;

  beforeEach(() => {
    context = new ContextManager();
  });

  describe('Budget Management', () => {
    it('stores budget preferences', () => {
      context.updateBudget(20000, 50000);
      const budget = context.getBudget();
      
      expect(budget).not.toBeNull();
      expect(budget?.min).toBe(20000);
      expect(budget?.max).toBe(50000);
    });

    it('updates budget with only max value', () => {
      context.updateBudget(undefined, 30000);
      const budget = context.getBudget();
      
      expect(budget?.max).toBe(30000);
      expect(budget?.min).toBeUndefined();
    });

    it('detects budget preference existence', () => {
      expect(context.hasBudgetPreference()).toBe(false);
      
      context.updateBudget(undefined, 40000);
      expect(context.hasBudgetPreference()).toBe(true);
    });
  });

  describe('Brand Tracking', () => {
    it('adds brands to preferences', () => {
      context.addBrand('Samsung');
      context.addBrand('Apple');
      
      const prefs = context.getPreferences();
      expect(prefs.brands).toEqual(['Apple', 'Samsung']);
    });

    it('limits brands to maxBrands config', () => {
      const limitedContext = new ContextManager({ maxBrands: 2 });
      
      limitedContext.addBrand('Samsung');
      limitedContext.addBrand('Apple');
      limitedContext.addBrand('OnePlus');
      limitedContext.addBrand('Xiaomi');
      
      const prefs = limitedContext.getPreferences();
      expect(prefs.brands).toHaveLength(2);
      expect(prefs.brands).toEqual(['Xiaomi', 'OnePlus']);
    });

    it('avoids duplicate brands (case-insensitive)', () => {
      context.addBrand('Samsung');
      context.addBrand('samsung');
      context.addBrand('SAMSUNG');
      
      const prefs = context.getPreferences();
      expect(prefs.brands).toHaveLength(1);
    });
  });

  describe('Feature Tracking', () => {
    it('adds features to preferences', () => {
      context.addFeature('gaming');
      context.addFeature('long battery');
      
      const prefs = context.getPreferences();
      expect(prefs.features).toEqual(['long battery', 'gaming']);
    });

    it('limits features to maxFeatures config', () => {
      const limitedContext = new ContextManager({ maxFeatures: 2 });
      
      limitedContext.addFeature('gaming');
      limitedContext.addFeature('lightweight');
      limitedContext.addFeature('5g');
      
      const prefs = limitedContext.getPreferences();
      expect(prefs.features).toHaveLength(2);
    });

    it('avoids duplicate features', () => {
      context.addFeature('gaming');
      context.addFeature('Gaming');
      
      const prefs = context.getPreferences();
      expect(prefs.features).toHaveLength(1);
    });
  });

  describe('Search History', () => {
    it('records search history entries', () => {
      context.addSearchHistory('laptop under 50000', 5, 'laptops');
      context.addSearchHistory('samsung phone', 8, 'phones');
      
      const history = context.getSearchHistory();
      expect(history).toHaveLength(2);
      expect(history[0].query).toBe('samsung phone');
      expect(history[1].query).toBe('laptop under 50000');
    });

    it('limits history to maxSearchHistory config', () => {
      const limitedContext = new ContextManager({ maxSearchHistory: 3 });
      
      limitedContext.addSearchHistory('query1', 5);
      limitedContext.addSearchHistory('query2', 5);
      limitedContext.addSearchHistory('query3', 5);
      limitedContext.addSearchHistory('query4', 5);
      
      const history = limitedContext.getSearchHistory();
      expect(history).toHaveLength(3);
      expect(history[0].query).toBe('query4');
    });

    it('tracks result counts', () => {
      context.addSearchHistory('laptop', 12);
      
      const history = context.getSearchHistory();
      expect(history[0].resultCount).toBe(12);
    });
  });

  describe('Message Extraction', () => {
    it('extracts budget from "under" pattern', () => {
      context.extractFromMessage('I want a laptop under 50000');
      
      const budget = context.getBudget();
      expect(budget?.max).toBe(50000);
    });

    it('extracts budget range', () => {
      context.extractFromMessage('Looking for phones between ₹20000-₹40000');
      
      const budget = context.getBudget();
      expect(budget?.min).toBe(20000);
      expect(budget?.max).toBe(40000);
    });

    it('extracts brand mentions', () => {
      context.extractFromMessage('I prefer Samsung or Apple products');
      
      const prefs = context.getPreferences();
      expect(prefs.brands).toContain('Samsung');
      expect(prefs.brands).toContain('Apple');
    });

    it('extracts feature keywords', () => {
      context.extractFromMessage('Need a gaming laptop with long battery life');
      
      const prefs = context.getPreferences();
      expect(prefs.features).toContain('gaming');
      expect(prefs.features).toContain('long battery');
    });

    it('extracts location mentions', () => {
      context.extractFromMessage('Delivery to Mumbai needed');
      
      const prefs = context.getPreferences();
      expect(prefs.location).toBe('Mumbai');
    });

    it('handles complex messages with multiple extractions', () => {
      context.extractFromMessage('I want a Samsung gaming phone under 30000 in Bangalore');
      
      const prefs = context.getPreferences();
      expect(prefs.brands).toContain('Samsung');
      expect(prefs.features).toContain('gaming');
      expect(prefs.location).toBe('Bangalore');
      
      const budget = context.getBudget();
      expect(budget?.max).toBe(30000);
    });
  });

  describe('Suggestions Generation', () => {
    it('suggests budget increase for low budgets', () => {
      context.updateBudget(undefined, 30000);
      
      const suggestions = context.generateSuggestions();
      expect(suggestions.some(s => s.includes('increasing budget'))).toBe(true);
    });

    it('shows brand preferences in suggestions', () => {
      context.addBrand('Samsung');
      context.addBrand('Apple');
      
      const suggestions = context.generateSuggestions();
      expect(suggestions.some(s => s.includes('Samsung') && s.includes('Apple'))).toBe(true);
    });

    it('warns about consistently low results', () => {
      context.addSearchHistory('very specific query', 1);
      context.addSearchHistory('another narrow query', 2);
      
      const suggestions = context.generateSuggestions();
      expect(suggestions.some(s => s.includes('few results'))).toBe(true);
    });

    it('shows recent search categories', () => {
      context.addSearchHistory('query1', 5, 'laptops');
      context.addSearchHistory('query2', 8, 'phones');
      
      const suggestions = context.generateSuggestions();
      expect(suggestions.some(s => s.includes('Recent searches'))).toBe(true);
    });
  });

  describe('Memory Control', () => {
    it('respects memoryEnabled=false', () => {
      const noMemoryContext = new ContextManager({ memoryEnabled: false });
      
      noMemoryContext.updateBudget(undefined, 50000);
      noMemoryContext.addBrand('Samsung');
      
      expect(noMemoryContext.hasBudgetPreference()).toBe(false);
      expect(noMemoryContext.getPreferences().brands).toBeUndefined();
    });

    it('can disable memory after creation', () => {
      context.updateBudget(undefined, 50000);
      context.setMemoryEnabled(false);
      
      expect(context.hasContext()).toBe(false);
    });

    it('resets all context', () => {
      context.updateBudget(undefined, 50000);
      context.addBrand('Samsung');
      context.addSearchHistory('query', 5);
      
      expect(context.hasContext()).toBe(true);
      
      context.reset();
      
      expect(context.hasContext()).toBe(false);
      expect(context.hasBudgetPreference()).toBe(false);
    });
  });

  describe('Context State', () => {
    it('detects if context has meaningful data', () => {
      expect(context.hasContext()).toBe(false);
      
      context.addBrand('Samsung');
      expect(context.hasContext()).toBe(true);
    });

    it('returns full state snapshot', () => {
      context.updateBudget(20000, 50000);
      context.addBrand('Samsung');
      context.addSearchHistory('test query', 5);
      
      const state = context.getState();
      
      expect(state.preferences.budget).toBeDefined();
      expect(state.preferences.brands).toHaveLength(1);
      expect(state.searchHistory).toHaveLength(1);
      expect(state.lastInteraction).toBeInstanceOf(Date);
    });
  });
});
