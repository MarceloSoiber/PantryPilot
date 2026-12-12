import { describe, expect, it } from 'vitest';
import { GraphStore } from './graph-store';

describe('GraphStore', () => {
  it('tracks observed events and their next possible stage without hiding repetitions', () => {
    const store = new GraphStore();
    expect(store.status()).toBe('idle');
    expect(store.completed()).toEqual([]);
    expect(store.history()).toEqual([]);
    expect(store.next()).toBeNull();

    store.start();
    expect(store.status()).toBe('running');
    store.record({ node: 'retrieve', documents: [] });
    expect(store.next()).toBe('grade');
    store.record({ node: 'grade', sufficient: false, missingAspects: ['tempo'] });
    expect(store.next()).toBeNull();
    store.record({ node: 'webSearch' });
    expect(store.next()).toBe('retrieve');
    store.record({ node: 'retrieve', documents: [] });
    store.record({ node: 'grade', sufficient: true, missingAspects: [] });
    expect(store.next()).toBe('answer');
    expect(store.history()).toEqual(['retrieve', 'grade', 'webSearch', 'retrieve', 'grade']);
    expect(store.completed()).toEqual(['retrieve', 'grade', 'webSearch']);
    store.record({ node: 'answer', answer: 'Pronto.' });
    expect(store.status()).toBe('complete');
    expect(store.next()).toBeNull();
    expect(store.completed()).toEqual(['retrieve', 'grade', 'webSearch', 'answer']);
  });

  it('retains completed stages on failure and resets for the next request', () => {
    const store = new GraphStore();
    store.start();
    store.record({ node: 'retrieve', documents: [] });
    store.record({ node: 'grade', sufficient: false, missingAspects: [] });
    store.fail();
    expect(store.status()).toBe('error');
    expect(store.next()).toBeNull();
    expect(store.completed()).toEqual(['retrieve', 'grade']);
    expect(store.history()).toEqual(['retrieve', 'grade']);

    store.start();
    expect(store.status()).toBe('running');
    expect(store.completed()).toEqual([]);
    expect(store.history()).toEqual([]);
    expect(store.next()).toBeNull();
  });

  it('completes without reporting a skipped web search as completed', () => {
    const store = new GraphStore();
    store.start();
    store.record({ node: 'retrieve', documents: [] });
    store.record({ node: 'grade', sufficient: true, missingAspects: [] });
    store.record({ node: 'answer', answer: 'Pronto.' });
    expect(store.status()).toBe('complete');
    expect(store.completed()).toEqual(['retrieve', 'grade', 'answer']);
    expect(store.history()).toEqual(['retrieve', 'grade', 'answer']);
  });
});
