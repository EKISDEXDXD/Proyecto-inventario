import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { MovimientosComponent as Movimientos } from './movimientos';

describe('Movimientos', () => {
  let component: Movimientos;
  let fixture: ComponentFixture<Movimientos>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Movimientos],
    }).compileComponents();

    fixture = TestBed.createComponent(Movimientos);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should scroll the product search to the top on mobile focus', () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    vi.useFakeTimers();

    const input = document.createElement('input');
    input.scrollIntoView = vi.fn();
    const focusEvent = new FocusEvent('focus');
    Object.defineProperty(focusEvent, 'currentTarget', { value: input });

    component.onProductSearchFocus(focusEvent);
    vi.advanceTimersByTime(250);

    expect(component.showProductDropdown).toBe(true);
    expect(input.scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });

    vi.useRealTimers();
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
  });

  it('should restore search results when reopening the product dropdown with an existing query', () => {
    component['displayProducts'] = [
      { id: 1, name: 'Media de ron', description: '' },
      { id: 2, name: 'Cerveza', description: '' }
    ];
    component['buildProductSearchIndex']();
    component.productSearchTerm = 'media';

    component.closeProductDropdown();
    component.openProductDropdown();

    expect(component.productSearchTerm).toBe('media');
    expect(component.filteredProductsForAutocomplete.map(product => product.name)).toEqual(['Media de ron']);
    expect(component.showProductDropdown).toBe(true);
  });

  it('should restore the last used active payment method for the current user and store', () => {
    component.userId = 7;
    component.storeId = 4;
    const method = {
      id: 12,
      name: 'QR',
      type: 'QR',
      imageUrl: null,
      color: '#6366F1',
      isActive: true,
      createdAt: '',
      updatedAt: ''
    };
    const storageKey = component['getLastUsedPaymentMethodStorageKey']();
    localStorage.setItem(storageKey, String(method.id));

    component.restoreLastUsedPaymentMethod([method]);

    expect(component.selectedPaymentMethod).toEqual(method);
    expect(component.selectedPaymentMethodConfigId).toBe(method.id);
    localStorage.removeItem(storageKey);
  });

  it('should remember a payment method scoped to the current user and store', () => {
    component.userId = 7;
    component.storeId = 4;
    const storageKey = component['getLastUsedPaymentMethodStorageKey']();

    component['rememberLastUsedPaymentMethod'](12);

    expect(localStorage.getItem(storageKey)).toBe('12');
    localStorage.removeItem(storageKey);
  });

  it('should discard a remembered payment method that is no longer active', () => {
    component.userId = 7;
    component.storeId = 4;
    const storageKey = component['getLastUsedPaymentMethodStorageKey']();
    localStorage.setItem(storageKey, '12');

    component.restoreLastUsedPaymentMethod([]);

    expect(component.selectedPaymentMethod).toBeNull();
    expect(localStorage.getItem(storageKey)).toBeNull();
  });

  it('should count only purchase and sale reasons in the stats grid', () => {
    component.transactions = [
      { id: 1, type: 'ENTRADA', reason: 'COMPRA', dateTime: new Date().toISOString() },
      { id: 2, type: 'ENTRADA', reason: 'AJUSTE', dateTime: new Date().toISOString() },
      { id: 3, type: 'ENTRADA', reason: 'DEVOLUCIÓN', dateTime: new Date().toISOString() },
      { id: 4, type: 'SALIDA', reason: 'VENTA', dateTime: new Date().toISOString() },
      { id: 5, type: 'SALIDA', reason: 'PERDIDA', dateTime: new Date().toISOString() },
      { id: 6, type: 'SALIDA', reason: 'DEVOLUCION', dateTime: new Date().toISOString() },
      { id: 7, type: 'SALIDA', reason: 'AJUSTE', dateTime: new Date().toISOString() }
    ];

    expect(component.entradasCount).toBe(1);
    expect(component.salidasCount).toBe(1);
  });

  it('should count today sales beyond the paginated history results', () => {
    const dateTime = new Date();
    component.transactions = Array.from({ length: 50 }, (_, index) => ({
      id: index + 1,
      type: 'SALIDA',
      reason: 'VENTA',
      dateTime
    }));
    component['todayStatsTransactions'] = Array.from({ length: 57 }, (_, index) => ({
      id: index + 1,
      type: 'SALIDA',
      reason: 'VENTA',
      dateTime
    }));

    component.applyFilters();

    expect(component.salidasCount).toBe(57);
    expect(component.todaySalidas).toHaveLength(57);
  });

  it('should open today movement modals when the history is collapsed', () => {
    component.showHistoryList = false;
    component.historyLoaded = true;

    component.openTodayEntriesModal();
    expect(component.showHistoryList).toBe(true);
    expect(component.showTodayEntriesModal).toBe(true);

    component.closeTodayEntriesModal();
    component.showHistoryList = false;

    component.openTodaySalidasModal();
    expect(component.showHistoryList).toBe(true);
    expect(component.showTodaySalidasModal).toBe(true);
  });

  it('should preserve the selected product and quantity when changing movement type', () => {
    component.movement = { type: 'ENTRADA', productId: 42, quantity: 7, reason: 'VENTA' };
    component.selectedProductId = 42;
    component.productSearchTerm = 'Cerveza';
    component.selectedLoteId = 43;
    component.availableLotes = [{ id: 43, name: 'Lote seleccionado' }];

    component.onMovementTypeChange();

    expect(component.movement.productId).toBe(42);
    expect(component.movement.quantity).toBe(7);
    expect(component.productSearchTerm).toBe('Cerveza');
    expect(component.selectedProductId).toBe(42);
    expect(component.selectedLoteId).toBe(43);
    expect(component.availableLotes.length).toBe(1);
    expect(component.movement.reason).toBe('COMPRA');
  });

  it('should mark the lot selector red only when the selected lot stock is zero', () => {
    component.availableLotes = [
      { id: 1, stock: 0 },
      { id: 2, stock: 5 }
    ];

    component.selectedLoteId = 1;
    expect(component.isSelectedLoteOutOfStock).toBe(true);

    component.selectedLoteId = 2;
    expect(component.isSelectedLoteOutOfStock).toBe(false);

    component.selectedLoteId = 3;
    expect(component.isSelectedLoteOutOfStock).toBe(false);
  });

  it('should clear the product search but keep the last product image and movement settings', () => {
    const lastProduct = { id: 42, name: 'Cerveza', imageProductId: 42 };
    component.movement = { type: 'ENTRADA', productId: 43, quantity: 6, reason: 'COMPRA' };
    component.productSearchTerm = 'Cerveza';
    component.selectedProductId = 42;
    component.selectedLoteId = 43;
    component.availableLotes = [{ id: 43 }];

    component['clearMovementProductSelection'](lastProduct);

    expect(component.productSearchTerm).toBe('');
    expect(component.movement.productId).toBe(0);
    expect(component.selectedProductId).toBe(0);
    expect(component.movement.type).toBe('ENTRADA');
    expect(component.movement.reason).toBe('COMPRA');
    expect(component.movement.quantity).toBe(6);
    expect(component.selectedProductForImage).toBe(lastProduct);
    expect(component.availableLotes).toEqual([]);
  });

  it('should display recently selected products in most-recent-first order', () => {
    const storageKey = 'recent_products_movement';
    localStorage.setItem(storageKey, JSON.stringify([2, 1]));
    component.products = [
      { id: 1, name: 'Producto anterior', isActive: true, isActiveForSale: true, stock: 5 },
      { id: 2, name: 'Último elegido', isActive: true, isActiveForSale: true, stock: 8 }
    ];
    component['lotesMap'] = new Map();

    component['loadRecentProducts']();

    expect(component.recentProducts.map(product => product.id)).toEqual([2, 1]);
    localStorage.removeItem(storageKey);
  });

  it('should show recently selected image products before newest registered image products', () => {
    component.products = [
      { id: 1, name: 'Producto antiguo', isActive: true, isActiveForSale: true, stock: 5, image: { imagePath: 'old.jpg' } },
      { id: 2, name: 'Último elegido', isActive: true, isActiveForSale: true, stock: 8, image: { imagePath: 'recent.jpg' } },
      { id: 3, name: 'Producto nuevo', isActive: true, isActiveForSale: true, stock: 2, image: { imagePath: 'new.jpg' } },
      { id: 4, name: 'Sin imagen', isActive: true, isActiveForSale: true, stock: 4 }
    ];
    component['lotesMap'] = new Map();
    component['displayProducts'] = component['getInventoryDisplayProducts']();
    component.recentProducts = [component['displayProducts'][1]];

    component['updateRecentImageProducts']();

    expect(component.recentImageProducts.map(product => product.id)).toEqual([2, 3, 1]);
  });

  it('should show totals for today and yesterday only in the movement products modal', () => {
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    const twoDaysAgo = new Date(today);
    twoDaysAgo.setDate(twoDaysAgo.getDate() - 2);
    component.transactions = [
      { id: 1, productId: 1, type: 'ENTRADA', reason: 'COMPRA', quantity: 10, product: { cost: 8, price: 15 }, dateTime: today },
      { id: 2, productId: 1, type: 'ENTRADA', reason: 'AJUSTE', quantity: 2, product: { cost: 8, price: 15 }, dateTime: today },
      { id: 3, productId: 1, type: 'SALIDA', reason: 'VENTA', quantity: 3, product: { cost: 8, price: 15 }, dateTime: today },
      { id: 4, productId: 1, type: 'SALIDA', reason: 'VENTA', quantity: 20, product: { cost: 4, price: 12 }, dateTime: yesterday },
      { id: 5, productId: 1, type: 'SALIDA', reason: 'VENTA', quantity: 100, product: { cost: 5, price: 20 }, dateTime: twoDaysAgo }
    ];

    component.applyFilters();
    component.openMovementProductsModal();

    expect(component.movementDaySummaries.length).toBe(2);
    expect(component.movementDaySummaries[0].label).toBe(`Hoy · ${String(today.getDate()).padStart(2, '0')}/${String(today.getMonth() + 1).padStart(2, '0')}/${today.getFullYear()}`);
    expect(component.movementDaySummaries[0].entries).toBe(12);
    expect(component.movementDaySummaries[0].entryCost).toBe(80);
    expect(component.movementDaySummaries[0].sales).toBe(3);
    expect(component.movementDaySummaries[0].salesRevenue).toBe(45);
    expect(component.movementDaySummaries[0].salesCost).toBe(24);
    expect(component.movementDaySummaries[0].grossProfit).toBe(21);
    expect(component.movementDaySummaries[1].label).toBe(`Ayer · ${String(yesterday.getDate()).padStart(2, '0')}/${String(yesterday.getMonth() + 1).padStart(2, '0')}/${yesterday.getFullYear()}`);
    expect(component.movementDaySummaries[1].sales).toBe(20);
    expect(component.movementDaySummaries[1].salesRevenue).toBe(240);
    expect(component.movementDaySummaries[1].salesCost).toBe(80);
    expect(component.movementDaySummaries[1].grossProfit).toBe(160);
  });

  it('should keep the movement history collapsed by default', () => {
    expect(component.showHistoryList).toBe(false);
  });

  it('should update the selected cart item instead of adding a duplicate', () => {
    const product = { id: 42, name: 'Cerveza', price: 18 };
    component.products = [product];
    component.cartItems = [{
      tempId: 123,
      productId: 42,
      productName: 'Cerveza',
      type: 'SALIDA',
      quantity: 1,
      reason: 'VENTA'
    }];
    component.editingCartItemIndex = 0;
    component.movement = { type: 'SALIDA', productId: 42, quantity: 4, reason: 'AJUSTE' };
    component.selectedProductForImage = product;

    component.addToCart();

    expect(component.cartItems).toHaveLength(1);
    expect(component.cartItems[0].tempId).toBe(123);
    expect(component.cartItems[0].quantity).toBe(4);
    expect(component.cartItems[0].reason).toBe('AJUSTE');
    expect(component.editingCartItemIndex).toBeNull();
  });

  it('should load a cart item and its selected lot into the movement form', () => {
    component.products = [
      { id: 42, name: 'Cerveza', parentId: null, isActiveForSale: false, isActive: true },
      { id: 43, name: 'Cerveza lote', parentId: 42, isActiveForSale: true, isActive: true }
    ];
    component.cartItems = [{
      productId: 43,
      type: 'SALIDA',
      quantity: 2,
      reason: 'VENTA'
    }];

    component.editCartItem(0);

    expect(component.editingCartItemIndex).toBe(0);
    expect(component.movement).toEqual({
      type: 'SALIDA',
      productId: 43,
      quantity: 2,
      reason: 'VENTA'
    });
    expect(component.selectedLoteId).toBe(43);
  });
});
