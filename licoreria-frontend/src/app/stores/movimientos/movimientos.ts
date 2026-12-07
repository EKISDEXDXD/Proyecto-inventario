import { Component, OnInit, OnDestroy, ChangeDetectorRef, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { JwtHelper } from '../../core/jwt.helper';
import { ApiConfigService } from '../../auth/api-config.service';
import { DescriptionModalComponent } from '../inventario/description-modal.component';
import { LotesService } from '../../services/lotes.service';
import { ReportService, Report } from '../../home/dashboard-info/report.service';
import { CurrencyFormatPipe } from '../../pipes/currency-format.pipe';
import { ClickOutsideDirective } from '../../core/directives/click-outside.directive';
import { PaymentMethodModalComponent } from './payment-method-modal.component';
import { PaymentMethodConfig } from '../../settings/payment-method-config.service';
import { CashControlService } from '../../services/cash-control.service';
import { PaymentNotificationsService } from '../../services/payment-notifications.service';
import { PaymentNotificationsSocketService } from '../../services/payment-notifications-socket.service';
import { Subject } from 'rxjs';
import { debounceTime, distinctUntilChanged } from 'rxjs/operators';
import Fuse from 'fuse.js';

@Component({
  selector: 'app-movimientos',
  standalone: true,
  imports: [CommonModule, FormsModule, CurrencyFormatPipe, ClickOutsideDirective, PaymentMethodModalComponent, DescriptionModalComponent],
  templateUrl: './movimientos.html',
  styleUrl: './movimientos.css'
})
export class MovimientosComponent implements OnInit, OnDestroy {
  @ViewChild(PaymentMethodModalComponent) paymentMethodModal!: PaymentMethodModalComponent;

  storeId: number = 0;
  store: any = null;
  products: any[] = [];
  filteredProducts: any[] = [];
  private displayProducts: any[] = [];
  private lotesMap: Map<number, any[]> = new Map();
  // Cache para mapa id -> nombre de producto (mejora rendimiento en filtros)
  private productNameMap: { [id: number]: string } = {};
  // Propiedades del selector de lotes
  selectedLote: any = null;
  lotesForSelected: any[] = [];
  activeLoteId: number | null = null;

  transactions: any[] = []; // Los datos originales de la API
  filteredMovimientos: any[] = []; // Los datos que se muestran
  // Estadísticas del día, calculadas una vez en recomputeTodayStats() en vez de en cada ciclo de CD
  todayTransactions: any[] = [];
  todayEntradas: any[] = [];
  todaySalidas: any[] = [];
  private todayStatsTransactions: any[] | null = null;
  todayCount = 0;
  entradasCount = 0;
  salidasCount = 0;
  searchTerm: string = '';
  historySearchTerm: string = '';
  historyFilterType: 'TODOS' | 'ENTRADA' | 'SALIDA' = 'TODOS';
  historyFilterReason: 'TODOS' | 'COMPRA' | 'VENTA' | 'AJUSTE' = 'TODOS';
  startDate: string = ''; // Para filtro de transacciones
  endDate: string = ''; // Para filtro de transacciones
  filterDateStart: string = ''; // Para filtrador de fecha en historial
  filterDateEnd: string = ''; // Para filtrador de fecha en historial
  expenseFilterStartDate: string = '';
  expenseFilterEndDate: string = '';
  expenseFilterType: 'TODOS' | 'GASTO_TIENDA' | 'GASTO_USUARIO' | 'AJUSTE_MANUAL' = 'TODOS';
  showManualExpenseDateFilter = false;
  loading: boolean = false;
  historyLoaded = false;
  historyLoading = false;
  historyHasMore = true;
  private historyPage = 0;
  private readonly historyPageSize = 200;
  
  userId: number | null = null;
  userName: string = '';

  // Administrative Costs properties
  administrativeCosts: any[] = [];
  adminCostMovements: any[] = [];
  loadingAdminCosts: boolean = false;
  showAdminCostMovementForm: boolean = false;

  // Cash control manual properties
  cashControlEntries: any[] = [];
  cashControlSummary: any = {
    moneyReal: 0,
    moneyPhysical: 0,
    storeMoney: 0,
    grossProfitMoney: 0,
    totalExpenses: 0,
    balanceAvailable: 0,
    dailyFlowClosed: false
  };
  loadingCashControl: boolean = false;
  showCashControlForm: boolean = false;
  showDailyFlowPasswordModal: boolean = false;
  showDailyFlowHistoryModal: boolean = false;
  showManualSummaryEditor: boolean = false;
  dailyFlowPassword: string = '';
  dailyFlowHistory: Array<{ date: string; label: string; entries: number; entryCost: number; sales: number; salesRevenue: number; salesCost: number; grossProfit: number }> = [];
  allDailyFlowHistory: Array<{ date: string; label: string; entries: number; entryCost: number; sales: number; salesRevenue: number; salesCost: number; grossProfit: number }> = [];
  private dailyFlowDaysToShow = 3;
  @ViewChild('dailyFlowHistoryList') dailyFlowHistoryList?: ElementRef<HTMLElement>;
  manualSummaryForm = {
    storeMoney: 0,
    grossProfitMoney: 0,
    moneyPhysical: 0,
    moneyReal: 0,
    verificationPassword: ''
  };
  cashControlForm = {
    concept: '',
    amount: 0,
    expenseType: 'GASTO_USUARIO',
    moneyOrigin: 'TIENDA',
    detail: '',
    responsibleName: '',
    entryDate: new Date().toISOString().slice(0, 10),
    verificationPassword: ''
  };

  // UI State
  showProductsList: boolean = false;
  showHistoryList: boolean = false;
  showAdminMovementsList: boolean = false;
  showTransactionDetailModal: boolean = false;
  showTodayEntriesModal: boolean = false;
  showTodaySalidasModal: boolean = false;
  showProductDescriptionModal = false;
  selectedProductForDescription: any = null;
  selectedTransaction: any = null;
  transactionComment: string = '';
  showMovementProductsModal: boolean = false;
  movementProductsSummary: any[] = [];
  movementSuccessMessage = '';
  private movementSuccessTimeout: number | null = null;
  movementDaySummaries: Array<{
    label: string;
    entries: number;
    entryCost: number;
    sales: number;
    salesRevenue: number;
    salesCost: number;
    grossProfit: number;
  }> = [];

  // Shopping Cart State
  showCart: boolean = false;
  cartItems: any[] = [];
  editingCartItemIndex: number | null = null;
  isRegisteringAllMovements: boolean = false;
  isRegisteringQuickPurchase: boolean = false;
  selectedPaymentMethod: PaymentMethodConfig | null = null;
  selectedPaymentMethodConfigId: number | null = null;
  pendingCartRegistration: boolean = false;
  pendingQuickPurchase: boolean = false;
  quickPurchaseMovement: any | null = null;

  // Notificaciones de pago (webhook MacroDroid/Automate + WebSocket en tiempo real)
  showPaymentNotificationsPanel: boolean = false;
  paymentNotifications: any[] = [];
  loadingPaymentNotifications: boolean = false;
  notificationBeingLinked: any | null = null;

  // Reports Properties
  reports: Report[] = [];
  filteredReports: Report[] = [];
  reportLoading: boolean = false;
  showReportForm: boolean = false;
  editingReportId: number | null = null;
  title: string = '';
  description: string = '';
  reportDate: string = '';
  reportColor: string = '#5856D6';
  reportColors = [
    { label: 'Violeta', value: '#5856D6' },
    { label: 'Verde', value: '#34C759' },
    { label: 'Naranja', value: '#FF9500' },
    { label: 'Rosa', value: '#E83E8C' },
    { label: 'Azul', value: '#007AFF' },
    { label: 'Turquesa', value: '#00A7A0' },
    { label: 'Rojo', value: '#FF3B30' },
    { label: 'Cereza', value: '#D92D55' },
    { label: 'Esmeralda', value: '#149B76' },
    { label: 'Terracota', value: '#D46A32' }
  ];
  filterStartDate: string = '';
  filterEndDate: string = '';
  searchQuery: string = '';
  showFilters: boolean = false;
  currentPage: number = 0;
  pageSize: number = 10;
  totalPages: number = 0;

  // Form fields
  movement = {
    type: 'SALIDA',
    productId: 0,
    quantity: 1,
    reason: 'VENTA'
  };

  // Autocomplete de productos
  productSearchTerm: string = '';
  selectedProductId: number = 0;
  filteredProductsForAutocomplete: any[] = [];
  showProductDropdown: boolean = false;
  recentProducts: any[] = [];
  recentImageProducts: any[] = [];
  showRecentImageProducts = false;
  // Producto seleccionado para mostrar su vista previa de imagen en el formulario
  selectedProductForImage: any = null;
  selectedProductImageFailed = false;
  brokenRecentImageProductIds = new Set<number>();
  private paymentSwipeStartX: number | null = null;
  paymentSwipeAnimation: 'next' | 'previous' | '' = '';
  private productSearchSubject = new Subject<string>();
  private readonly RECENT_PRODUCTS_KEY = 'recent_products_movement';
  private readonly LAST_USED_PAYMENT_METHOD_KEY = 'last_used_payment_method';
  private readonly MAX_RECENT_PRODUCTS = 5;
  // Índice de búsqueda difusa (tolerante a errores de tipeo) sobre los productos del inventario
  private productSearchIndex: Fuse<any> | null = null;

  // Lotes del producto seleccionado
  availableLotes: any[] = [];
  selectedLoteId: number = 0;
  showLotesDropdown: boolean = false;

  // Motivos disponibles según el tipo
  availableReasons: Array<{ value: string; label: string }> = [];

  // Administrative Cost Movement form
  adminCostMovement = {
    administrativeCostId: 0,
    amountPaid: 0,
    type: 'PAGO',
    dateTime: new Date()
  };

  private apiStoresUrl: string = '';
  private apiProductsUrl: string = '';
  private apiTransactionsUrl: string = '';
  private apiAdminCostsUrl: string = '';
  private apiAdminCostMovementsUrl: string = '';
  private jwtHelper = new JwtHelper();
  private refreshInterval: any = null;
  isExternalMode: boolean = false;

  private initializeApiUrls() {
    this.apiStoresUrl = this.apiConfig.getApiUrl('/api/stores');
    this.apiProductsUrl = this.apiConfig.getApiUrl('/api/products');
    this.apiTransactionsUrl = this.apiConfig.getApiUrl('/api/transactions');
    this.apiAdminCostsUrl = this.apiConfig.getApiUrl('/api/administrative-costs');
    this.apiAdminCostMovementsUrl = this.apiConfig.getApiUrl('/api/administrative-cost-movements');
  }

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private http: HttpClient,
    private cdr: ChangeDetectorRef,
    private apiConfig: ApiConfigService,
    public reportService: ReportService,
    private lotesService: LotesService,
    private cashControlService: CashControlService,
    private paymentNotificationsService: PaymentNotificationsService,
    private paymentNotificationsSocket: PaymentNotificationsSocketService
  ) { }

  ngOnInit() {
    this.initializeApiUrls();
    this.checkExternalAccess();
    this.extractUserIdFromToken();
    this.tryLoadStoreData();
    this.watchStoreIdChanges();
    this.loadReports();
    this.initializeProductSearchDebounce();
    this.loadRecentProducts();
    this.updateAvailableReasons();
  }

  ngOnDestroy() {
    // Limpiar el intervalo cuando se destruye el componente
    if (this.refreshInterval) {
      clearInterval(this.refreshInterval);
    }
    if (this.movementSuccessTimeout !== null) {
      window.clearTimeout(this.movementSuccessTimeout);
    }
    this.productSearchSubject.complete();
    this.paymentNotificationsSocket.disconnect();
  }

  onTitleClick() {
    this.goBack();
  }

  // =============== MÉTODOS PARA AUTOCOMPLETE DE PRODUCTOS ===============

  private initializeProductSearchDebounce() {
    this.productSearchSubject.pipe(
      debounceTime(150),
      distinctUntilChanged()
    ).subscribe(() => {
      this.filterProductsForAutocomplete();
    });
  }

  private loadRecentProducts() {
    const stored = localStorage.getItem(this.RECENT_PRODUCTS_KEY);
    this.recentProducts = [];
    if (stored) {
      try {
        const parsedIds = JSON.parse(stored);
        const recentIds: number[] = Array.isArray(parsedIds)
          ? parsedIds.map(Number).filter((id, index, ids) => Number.isInteger(id) && id > 0 && ids.indexOf(id) === index)
          : [];
        const productsById = new Map(this.getInventoryDisplayProducts().map(product => [Number(product.id), product]));
        this.recentProducts = recentIds
          .flatMap(id => {
            const product = productsById.get(id);
            return product ? [product] : [];
          })
          .slice(0, this.MAX_RECENT_PRODUCTS);
      } catch (e) {
        console.error('Error loading recent products:', e);
      }
    }

    this.updateRecentImageProducts();
  }

  private updateRecentImageProducts(): void {
    const hasImage = (product: any) => Boolean(product?.image?.imagePath);
    const recentWithImages = this.recentProducts.filter(hasImage);
    const recentIds = new Set(recentWithImages.map(product => Number(product.id)));
    const newestWithImages = [...this.displayProducts]
      .filter(hasImage)
      .sort((first, second) => Number(second.rootProductId ?? second.id) - Number(first.rootProductId ?? first.id))
      .slice(0, this.MAX_RECENT_PRODUCTS)
      .filter(product => !recentIds.has(Number(product.id)));

    this.recentImageProducts = [...recentWithImages, ...newestWithImages];
  }

  toggleRecentImageProducts(): void {
    this.showRecentImageProducts = !this.showRecentImageProducts;
    if (this.showRecentImageProducts) {
      this.updateRecentImageProducts();
    }
  }

  closeRecentImageProducts(): void {
    this.showRecentImageProducts = false;
  }

  selectProductFromImagePicker(product: any): void {
    this.showRecentImageProducts = false;
    this.selectProductFromAutocomplete(product);
  }

  private saveRecentProduct(productId: number) {
    const stored = localStorage.getItem(this.RECENT_PRODUCTS_KEY);
    let recentIds: number[] = [];
    
    if (stored) {
      try {
        const parsedIds = JSON.parse(stored);
        recentIds = Array.isArray(parsedIds)
          ? parsedIds.map(Number).filter((id, index, ids) => Number.isInteger(id) && id > 0 && ids.indexOf(id) === index)
          : [];
      } catch (e) {
        console.error('Error parsing recent products:', e);
      }
    }

    // Remover si ya existe y agregar al inicio
    recentIds = recentIds.filter(id => id !== productId);
    recentIds.unshift(productId);
    
    // Guardar solo los últimos MAX_RECENT_PRODUCTS
    recentIds = recentIds.slice(0, this.MAX_RECENT_PRODUCTS);
    localStorage.setItem(this.RECENT_PRODUCTS_KEY, JSON.stringify(recentIds));
    
    // Actualizar array local
    this.loadRecentProducts();
  }

  onProductSearch() {
    this.productSearchSubject.next(this.productSearchTerm);
    this.openProductDropdown();
  }

  onProductSearchFocus(event: FocusEvent): void {
    this.openProductDropdown();

    if (window.innerWidth > 768 || !(event.currentTarget instanceof HTMLElement)) {
      return;
    }

    const searchInput = event.currentTarget;
    window.setTimeout(() => {
      searchInput.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 250);
  }

  // Quita tildes/mayúsculas para que la búsqueda ignore acentos ("cerveza" === "cervéza")
  private normalizeSearchText(text: string): string {
    return (text || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }

  // Reconstruye el índice de búsqueda difusa cada vez que cambia el inventario mostrado
  private buildProductSearchIndex() {
    this.displayProducts = this.displayProducts.map(product => ({
      ...product,
      normalizedName: this.normalizeSearchText(product?.name),
      normalizedDescription: this.normalizeSearchText(product?.description)
    }));

    this.productSearchIndex = new Fuse(this.displayProducts, {
      keys: [
        { name: 'normalizedName', weight: 0.7 },
        { name: 'normalizedDescription', weight: 0.3 }
      ],
      threshold: 0.35, // tolerancia a errores de tipeo (0 = exacto, 1 = todo coincide)
      ignoreLocation: true,
      minMatchCharLength: 2
    });
  }

  private filterProductsForAutocomplete() {
    this.filteredProductsForAutocomplete = this.computeAutocompleteMatches(this.productSearchTerm);
    this.showProductDropdown = true;
    this.cdr.detectChanges();
  }

  // Lógica pura de matching, reutilizada para refrescar resultados sin forzar la apertura del dropdown
  private computeAutocompleteMatches(rawTerm: string): any[] {
    const inventoryProducts = this.displayProducts;
    const rawSearch = rawTerm.trim();

    if (rawSearch === '' || !this.productSearchIndex) {
      return inventoryProducts;
    }

    const normalizedSearch = this.normalizeSearchText(rawSearch);

    // Coincidencias directas (substring, sin tildes) primero, con el nombre que empieza igual arriba de todo
    const exactMatches = inventoryProducts.filter(product =>
      (product.normalizedName || '').includes(normalizedSearch) ||
      (product.normalizedDescription || '').includes(normalizedSearch)
    ).sort((a, b) => {
      const aStarts = (a.normalizedName || '').startsWith(normalizedSearch) ? 0 : 1;
      const bStarts = (b.normalizedName || '').startsWith(normalizedSearch) ? 0 : 1;
      return aStarts - bStarts;
    });

    // Coincidencias difusas para completar cuando hay errores de tipeo (ej. "cervesa")
    const exactIds = new Set(exactMatches.map(product => product.id));
    const fuzzyMatches = this.productSearchIndex.search(normalizedSearch)
      .map(result => result.item)
      .filter(product => !exactIds.has(product.id));

    return [...exactMatches, ...fuzzyMatches];
  }

  // Reconstruye displayProducts/filteredProducts/autocomplete/índice de búsqueda a partir de products+lotesMap.
  // Debe llamarse después de cualquier mutación de stock para que la UI deje de mostrar datos obsoletos.
  private refreshProductDisplayCaches() {
    this.displayProducts = this.getInventoryDisplayProducts();
    this.buildProductSearchIndex();
    this.onSearch();
    this.filteredProductsForAutocomplete = this.computeAutocompleteMatches(this.productSearchTerm);
    this.loadRecentProducts();
    this.cdr.detectChanges();
  }

  openProductDropdown() {
    this.productSearchTerm = this.productSearchTerm || '';
    this.filteredProductsForAutocomplete = this.computeAutocompleteMatches(this.productSearchTerm);
    this.showProductDropdown = true;
    this.cdr.detectChanges();
  }

  closeProductDropdown() {
    this.showProductDropdown = false;
    this.cdr.detectChanges();
  }

  selectProductFromAutocomplete(product: any) {
    this.showRecentImageProducts = false;
    this.selectedProductId = product.id;
    this.movement.productId = product.id;
    this.productSearchTerm = product.name;
    this.showProductDropdown = false;
    this.selectedProductForImage = product;
    this.selectedProductImageFailed = false;
    this.saveRecentProduct(product.id);

    this.availableLotes = this.buildProductSelectionOptions(product);
    this.selectedLoteId = this.getDefaultSelectedLoteId(this.availableLotes);
    this.showLotesDropdown = false;

    if (this.selectedLoteId > 0) {
      this.movement.productId = this.selectedLoteId;
    } else {
      this.movement.productId = product.id;
    }

    setTimeout(() => {
      const quantityInput = document.querySelector('input[name="quantity"]') as HTMLInputElement;
      if (quantityInput) {
        quantityInput.focus();
      }
    }, 100);

    this.cdr.detectChanges();
  }

  private buildProductSelectionOptions(product: any): any[] {
    const inventoryProducts = Array.isArray(this.products) ? this.products : [];
    if (!product?.id) {
      return [];
    }

    const selectedProduct = inventoryProducts.find(item => item && item.id === product.id) || product;
    const rootProduct = selectedProduct.parentId == null
      ? selectedProduct
      : inventoryProducts.find(item => item && item.id === selectedProduct.parentId) || selectedProduct;

    const rootId = rootProduct?.id ?? selectedProduct.id;
    const relatedProducts = inventoryProducts.filter(item =>
      item && item.id && (item.id === rootId || item.parentId === rootId)
    );

    const options = relatedProducts.map(item => ({
      ...item,
      isRootOption: item.id === rootId,
      isActiveForSale: item.isActiveForSale === true,
      isActive: item.isActive !== false
    }));

    return options.filter((option, index, array) => array.findIndex(item => item.id === option.id) === index);
  }

  private getDefaultSelectedLoteId(options: any[]): number {
    const activeForSaleOption = options.find(option => option.isActiveForSale === true);
    if (activeForSaleOption) {
      return activeForSaleOption.id;
    }

    const activeOption = options.find(option => option.isActive !== false);
    return activeOption?.id ?? options[0]?.id ?? 0;
  }

  getSelectedLoteLabel(): string {
    const selected = this.availableLotes.find(lote => lote.id === this.selectedLoteId);
    if (!selected) {
      return 'Seleccionar lote...';
    }

    const parts = [selected.name];
    if (selected.isRootOption) {
      parts.push('Raíz');
    } else if (selected.isActiveForSale) {
      parts.push('Activo');
    }

    parts.push(`Stock: ${Number(selected.stock || 0)}`);
    parts.push(`Precio: $${Number(selected.price || 0)}`);
    return parts.join(' • ');
  }

  get isSelectedLoteOutOfStock(): boolean {
    const selected = this.availableLotes.find(lote => lote.id === this.selectedLoteId);
    return !!selected && Number(selected.stock ?? 0) === 0;
  }

  getLoteTypeLabel(lote: any): string {
    return lote?.isRootOption ? 'Producto raíz' : 'Lote';
  }

  selectLote(lote: any) {
    this.selectedLoteId = lote.id;
    this.movement.productId = lote.id;
    this.showLotesDropdown = false;
    this.cdr.detectChanges();
  }

  clearProductSearch() {
    this.showRecentImageProducts = false;
    this.productSearchTerm = '';
    this.selectedProductId = 0;
    this.movement.productId = 0;
    this.movement.quantity = 1;
    this.filteredProductsForAutocomplete = [];
    this.showProductDropdown = false;
    this.availableLotes = [];
    this.selectedLoteId = 0;
    this.showLotesDropdown = false;
    this.selectedProductForImage = null;
    this.cdr.detectChanges();
  }

  private clearMovementProductSelection(lastProduct: any): void {
    this.showRecentImageProducts = false;
    this.productSearchTerm = '';
    this.selectedProductId = 0;
    this.movement.productId = 0;
    this.filteredProductsForAutocomplete = [];
    this.showProductDropdown = false;
    this.availableLotes = [];
    this.selectedLoteId = 0;
    this.showLotesDropdown = false;
    this.selectedProductForImage = lastProduct;
    this.selectedProductImageFailed = false;
    this.cdr.detectChanges();
  }

  /**
   * Obtiene la URL de la imagen del producto seleccionado, o un placeholder si no tiene.
   */
  getSelectedProductImagePath(): string {
    return this.getProductImagePath(this.selectedProductForImage);
  }

  getProductImagePath(product: any): string {
    const imageProductId = Number(product?.imageProductId || product?.id || 0);
    if (imageProductId > 0) {
      const imageUrl = `${this.apiConfig.getApiUrl('/api/product-images')}/file/${imageProductId}`;
      const imageVersion = product?.image?.updatedAt || product?.image?.createdAt || product?.image?.id || product?.image?.imagePath;
      const cacheBust = imageVersion ? `?v=${encodeURIComponent(String(imageVersion))}` : '';
      return `${imageUrl}${cacheBust}`;
    }
    return this.getPlaceholderImage();
  }

  onSelectedProductImageError() {
    this.selectedProductImageFailed = true;
    this.cdr.markForCheck();
  }

  onRecentProductImageError(productId: number) {
    this.brokenRecentImageProductIds.add(Number(productId));
    this.cdr.markForCheck();
  }

  private getPlaceholderImage(): string {
    return 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMzAwIiBoZWlnaHQ9IjMwMCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48cmVjdCB3aWR0aD0iMzAwIiBoZWlnaHQ9IjMwMCIgZmlsbD0iI2VlZSIvPjx0ZXh0IHg9IjUwJSIgeT0iNTAlIiBmb250LXNpemU9IjE4IiBmaWxsPSIjYWFhIiB0ZXh0LWFuY2hvcj0ibWlkZGxlIiBkeT0iLjNlbSI+U2luIGltYWdlbjwvdGV4dD48L3N2Zz4=';
  }

  onProductSearchKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      this.closeProductDropdown();
    }
  }

  // =============== MÉTODOS PARA MOTIVOS DINÁMICOS ===============

  private updateAvailableReasons() {
    if (this.movement.type === 'ENTRADA') {
      // ENTRADA: COMPRA, AJUSTE
      this.availableReasons = [
        { value: 'COMPRA', label: 'Compra' },
        { value: 'AJUSTE', label: 'Ajuste' }
      ];
      // Si el reason actual no es válido, resetear a COMPRA
      if (this.movement.reason !== 'COMPRA' && this.movement.reason !== 'AJUSTE') {
        this.movement.reason = 'COMPRA';
      }
    } else if (this.movement.type === 'SALIDA') {
      // SALIDA: VENTA, DEVOLUCIÓN, PÉRDIDA, AJUSTE
      this.availableReasons = [
        { value: 'VENTA', label: 'Venta' },
        { value: 'DEVOLUCION', label: 'Devolución' },
        { value: 'PERDIDA', label: 'Pérdida' },
        { value: 'AJUSTE', label: 'Ajuste' }
      ];
      // Si el reason actual no es válido, resetear a VENTA
      if (this.movement.reason !== 'VENTA' && this.movement.reason !== 'DEVOLUCION' && 
          this.movement.reason !== 'PERDIDA' && this.movement.reason !== 'AJUSTE') {
        this.movement.reason = 'VENTA';
      }
    }
    this.cdr.detectChanges();
  }

  onMovementTypeChange() {
    this.updateAvailableReasons(); // Actualizar motivos disponibles
  }

  // =============== NOTIFICACIONES DE PAGO (webhook + WebSocket) ===============

  private initPaymentNotifications() {
    this.loadPaymentNotifications();
    this.paymentNotificationsSocket.subscribeToStore(this.storeId, (notification) => {
      this.paymentNotifications.unshift(notification);
      this.cdr.detectChanges();
    }).catch(err => console.error('No se pudo conectar al WebSocket de notificaciones de pago:', err));
  }

  private loadPaymentNotifications() {
    this.loadingPaymentNotifications = true;
    this.paymentNotificationsService.getByStore(this.storeId, 'PENDING').subscribe({
      next: (notifications) => {
        this.paymentNotifications = notifications;
        this.loadingPaymentNotifications = false;
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Error cargando notificaciones de pago:', err);
        this.loadingPaymentNotifications = false;
        this.cdr.detectChanges();
      }
    });
  }

  togglePaymentNotificationsPanel() {
    this.showPaymentNotificationsPanel = !this.showPaymentNotificationsPanel;
  }

  // Últimas transacciones (más recientes primero) sugeridas para vincular a una notificación
  getSuggestedTransactionsForLink(): any[] {
    return this.transactions.slice(0, 15);
  }

  startLinkingNotification(notification: any) {
    this.notificationBeingLinked = notification;
  }

  cancelLinkingNotification() {
    this.notificationBeingLinked = null;
  }

  confirmLinkNotification(transactionId: number) {
    if (!this.notificationBeingLinked) return;
    const notificationId = this.notificationBeingLinked.id;

    this.paymentNotificationsService.reconcile(notificationId, transactionId).subscribe({
      next: () => {
        this.paymentNotifications = this.paymentNotifications.filter(n => n.id !== notificationId);
        this.notificationBeingLinked = null;
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Error vinculando notificación de pago:', err);
        alert('No se pudo vincular la notificación a la venta. Inténtalo de nuevo.');
      }
    });
  }

  discardPaymentNotification(notification: any) {
    if (!confirm('¿Descartar esta notificación de pago?')) return;

    this.paymentNotificationsService.discard(notification.id).subscribe({
      next: () => {
        this.paymentNotifications = this.paymentNotifications.filter(n => n.id !== notification.id);
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Error descartando notificación de pago:', err);
        alert('No se pudo descartar la notificación. Inténtalo de nuevo.');
      }
    });
  }

  private checkExternalAccess() {
    const externalStore = sessionStorage.getItem('externalStore');

    // Obtener el ID de la ruta padre (tienda/:id)
    let currentUrlId: string | null = null;
    if (this.route.parent) {
      currentUrlId = this.route.parent.snapshot.paramMap.get('id');
    }

    // Fallback al método anterior si es necesario
    if (!currentUrlId) {
      currentUrlId = this.route.snapshot.paramMap.get('id');
    }

    if (externalStore && currentUrlId) {
      const data = JSON.parse(externalStore);

      if (data.id == currentUrlId && data.isExternal) {
        this.isExternalMode = true;
        return;
      }
    }

    this.isExternalMode = false;
  }

  private extractUserIdFromToken() {
    const token = localStorage.getItem('token');
    if (token) {
      this.userId = this.jwtHelper.getUserId(token);
      // Extraer nombre de usuario del token
      const payload = JSON.parse(atob(token.split('.')[1]));
      this.userName = payload.sub || 'Usuario';
      if (this.userId) {
        console.log('UserID extraído del token:', this.userId);
      } else {
        console.warn('No se pudo extraer el userId del token');
      }
    }
  }

  private tryLoadStoreData() {
    // Obtener ID de la ruta padre (tienda/:id)
    let initialStoreId = 0;
    if (this.route.parent) {
      const parentId = this.route.parent.snapshot.params['id'];
      if (parentId) {
        initialStoreId = +parentId;
      }
    }

    // Fallback al método anterior
    if (!initialStoreId) {
      initialStoreId = this.getStoreIdFromRoute(this.route);
    }

    if (initialStoreId > 0) {
      console.log('Cargando datos para storeId:', initialStoreId);
      this.storeId = initialStoreId;
      this.todayStatsTransactions = null;
      this.loadTodayTransactions();
      this.restoreHistoryState();
      this.loadStoreData();
      this.loadStoreProducts();
      this.loadAdministrativeCosts();
      this.loadAdministrativeCostMovements();
      this.loadCashControlData();
      this.initPaymentNotifications();
    }
  }

  private watchStoreIdChanges() {
    // Escuchar cambios en los parámetros de la ruta padre
    if (this.route.parent) {
      this.route.parent.params.subscribe(params => {
        const nextStoreId = +params['id'];
        if (nextStoreId && nextStoreId !== this.storeId) {
          console.log('Cambio de tienda detectado, nuevo storeId:', nextStoreId);
          this.storeId = nextStoreId;
          this.clearPaymentMethodSelection();
          this.restoreLastUsedPaymentMethod(this.paymentMethodModal?.paymentMethods ?? []);
          this.todayStatsTransactions = null;
          this.loadTodayTransactions();
          this.restoreHistoryState();
          this.loadStoreData();
          this.loadStoreProducts();
          this.loadAdministrativeCosts();
          this.loadAdministrativeCostMovements();
          this.loadCashControlData();
          this.initPaymentNotifications();
        }
      });
    }
  }

  private getStoreIdFromRoute(route: ActivatedRoute): number {
    let current: ActivatedRoute | null = route;
    while (current) {
      const id = current.snapshot.params['id'];
      if (id) {
        return +id;
      }
      current = current.parent;
    }
    return 0;
  }

  private isVisibleRootProduct(product: any): boolean {
    if (!product || !product.id || product.parentId) {
      return false;
    }

    return (product.isActive ?? true) && !(product.isDeleted ?? false);
  }

  private getLotesForProduct(productId: number): any[] {
    return this.lotesMap.get(productId) ?? [];
  }

  private getActiveLoteForProduct(productId: number): any | null {
    const lotes = this.getLotesForProduct(productId);
    return lotes.find(lote => lote?.isActive && lote?.isActiveForSale)
      ?? lotes.find(lote => lote?.isActive)
      ?? null;
  }

  private calculateDisplayStock(product: any): number {
    const rootStock = Number(product?.stock ?? 0);
    return this.getLotesForProduct(product?.id).reduce((total, lote) => {
      if (!lote || lote.isActive === false || lote.isDeleted === true) {
        return total;
      }
      return total + Number(lote.stock ?? 0);
    }, rootStock);
  }

  loadStoreData() {
    const token = localStorage.getItem('token');
    if (!token) return;

    const headers = new HttpHeaders({
      'Authorization': `Bearer ${token}`
    });

    this.http.get<any>(`${this.apiStoresUrl}/${this.storeId}`, { headers }).subscribe({
      next: (data) => {
        this.store = data;
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Error cargando tienda:', err);
      }
    });
  }

  private getInventoryDisplayProducts(): any[] {
    const inventoryProducts = Array.isArray(this.products) ? this.products : [];
    const visibleRootProducts = inventoryProducts.filter(product => this.isVisibleRootProduct(product));

    return visibleRootProducts.map(rootProduct => {
      const activeLote = this.getActiveLoteForProduct(rootProduct.id);
      const displayProduct = rootProduct.isActiveForSale ? rootProduct : (activeLote || rootProduct);

      return {
        ...displayProduct,
        rootProductId: rootProduct.id,
        image: displayProduct.image || rootProduct.image,
        imageProductId: displayProduct.image?.imagePath ? displayProduct.id : rootProduct.id,
        name: rootProduct.name,
        displayName: rootProduct.name,
        price: Number(displayProduct.price ?? rootProduct.price ?? 0),
        displayPrice: Number(displayProduct.price ?? rootProduct.price ?? 0),
        stock: this.calculateDisplayStock(rootProduct),
        displayStock: this.calculateDisplayStock(rootProduct)
      };
    });
  }

  loadStoreProducts() {
    const token = localStorage.getItem('token');
    if (!token) return;

    const headers = new HttpHeaders({
      'Authorization': `Bearer ${token}`
    });

    console.log('Cargando productos para storeId:', this.storeId);
    this.http.get<any[]>(`${this.apiProductsUrl}/store/${this.storeId}`, { headers }).subscribe({
      next: (data) => {
        console.log('Productos cargados, total:', data?.length);
        this.products = data || [];
        this.lotesMap = new Map();
        this.products
          .filter(product => product?.parentId)
          .forEach(lote => {
            const lotes = this.lotesMap.get(lote.parentId) ?? [];
            lotes.push(lote);
            this.lotesMap.set(lote.parentId, lotes);
          });
        // Construir cache de nombres para búsquedas rápidas
        this.productNameMap = {};
        this.products.forEach(p => {
          if (p && p.id) this.productNameMap[p.id] = p.name || ('Producto ' + p.id);
        });
        this.displayProducts = this.getInventoryDisplayProducts();
        this.buildProductSearchIndex();
        this.filteredProducts = [...this.displayProducts];
        this.filteredProductsForAutocomplete = [...this.displayProducts];
        this.loadRecentProducts();
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Error cargando productos:', err);
        this.products = [];
          this.displayProducts = [];
          this.lotesMap = new Map();
        this.filteredProducts = [];
        this.filteredProductsForAutocomplete = [];
        this.cdr.detectChanges();
      }
    });
  }

  loadTransactions(page = 0) {
    if (this.historyLoading || (!this.historyHasMore && page > 0)) return;
    const token = localStorage.getItem('token');
    if (!token) return;

    const headers = new HttpHeaders({
      'Authorization': `Bearer ${token}`
    });

    this.historyLoading = true;
    const endpoint = `${this.apiTransactionsUrl}/store/${this.storeId}/page?page=${page}&size=${this.historyPageSize}`;
    this.http.get<any>(endpoint, { headers }).subscribe({
      next: (data) => {
        const pageItems = Array.isArray(data) ? data : (Array.isArray(data?.content) ? data.content : []);
        this.transactions = page === 0 ? pageItems : [...this.transactions, ...pageItems];
        this.historyPage = page;
        this.historyHasMore = Array.isArray(data) ? false : data?.last !== true;
        this.applyTransactionFilters(); // Aplicar filtros después de cargar
        this.historyLoaded = true;
        this.historyLoading = false;
        // Si el modal de flujo diario está abierto, hacer scroll al final
        if (this.showDailyFlowHistoryModal) {
          this.scrollDailyFlowHistoryToBottom();
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Error cargando transacciones:', err);
        this.historyLoading = false;
        this.historyLoaded = true;
        this.cdr.detectChanges();
      }
    });
  }

  private loadTodayTransactions(): void {
    const token = localStorage.getItem('token');
    if (!token) return;

    const headers = new HttpHeaders({
      'Authorization': `Bearer ${token}`
    });
    const today = this.getLocalDateKey(new Date());
    const storeId = this.storeId;
    const endpoint = `${this.apiTransactionsUrl}/store/${storeId}?desde=${today}`;

    this.http.get<unknown>(endpoint, { headers }).subscribe({
      next: (data) => {
        if (storeId !== this.storeId) return;
        if (!Array.isArray(data)) {
          console.error('Respuesta inválida al cargar transacciones de hoy:', data);
          return;
        }
        this.todayStatsTransactions = data;
        this.recomputeTodayStats();
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error(`Error cargando transacciones de hoy para la tienda ${storeId}:`, err);
      }
    });
  }

  private sortTransactions() {
    this.transactions.sort((a, b) => new Date(b.dateTime).getTime() - new Date(a.dateTime).getTime());
    this.applyTransactionFilters();
  }

  trackByTransactionId(_index: number, transaction: any): number {
    return transaction?.id;
  }

  private sortAdminCostMovements() {
    this.adminCostMovements = this.adminCostMovements.sort((a, b) => new Date(b.dateTime).getTime() - new Date(a.dateTime).getTime());
  }

  onSearch() {
    if (this.searchTerm.trim() === '') {
      this.filteredProducts = [...this.displayProducts];
    } else {
      const search = this.searchTerm.toLowerCase().trim();
      this.filteredProducts = this.displayProducts.filter(product =>
        (product.name || '').toLowerCase().includes(search) ||
        (product.description || '').toLowerCase().includes(search)
      );
    }
  }

  // Filtrar transacciones por búsqueda y rango de fechas
  private applyTransactionFilters() {
    this.filteredMovimientos = this.transactions.filter(transaction => {
      // Filtro por término de búsqueda (producto)
      const productName = this.getProductName(transaction.productId).toLowerCase();
      const matchesSearch = !this.historySearchTerm ||
        productName.includes(this.historySearchTerm.toLowerCase().trim());
      const matchesType = this.historyFilterType === 'TODOS' ||
        this.normalizeTransactionType(transaction) === this.historyFilterType;
      const transactionReason = this.normalizeReason(transaction.reason ?? transaction.transactionReason);
      const matchesReason = this.historyFilterReason === 'TODOS' ||
        transactionReason === this.historyFilterReason;

      // Filtro por rango de fechas (filtrador de fecha en historial)
      const transactionDate = new Date(transaction.dateTime);
      const filterStartDate = this.filterDateStart ? new Date(this.filterDateStart) : null;
      const filterEndDate = this.filterDateEnd ? new Date(this.filterDateEnd) : null;

      let matchesDateFilter = true;
      if (filterStartDate) {
        if (!this.filterDateStart.includes('T')) {
          filterStartDate.setHours(0, 0, 0, 0);
        }
        matchesDateFilter = transactionDate >= filterStartDate;
      }
      if (filterEndDate && matchesDateFilter) {
        if (!this.filterDateEnd.includes('T')) {
          filterEndDate.setHours(23, 59, 59, 999);
        }
        matchesDateFilter = transactionDate <= filterEndDate;
      }

      // Filtro por rango de fechas (filtro compacto)
      const startDate = this.startDate ? new Date(this.startDate) : null;
      const endDate = this.endDate ? new Date(this.endDate) : null;

      let matchesCompactDateRange = true;
      if (startDate) {
        startDate.setHours(0, 0, 0, 0);
        matchesCompactDateRange = transactionDate >= startDate;
      }
      if (endDate && matchesCompactDateRange) {
        endDate.setHours(23, 59, 59, 999);
        matchesCompactDateRange = transactionDate <= endDate;
      }

      return matchesSearch && matchesType && matchesReason && matchesDateFilter && matchesCompactDateRange;
    });
    this.recomputeTodayStats();
    this.updateDailyFlowHistory();
  }

  // Con historiales grandes, filtrar this.transactions dentro de un getter se ejecutaba en cada ciclo
  // de detección de cambios. Ahora se calcula una sola vez aquí, cada vez que cambian las transacciones.
  private recomputeTodayStats(): void {
    const todayKey = this.getLocalDateKey(new Date());
    const sourceTransactions = this.todayStatsTransactions ?? this.transactions;
    this.todayTransactions = sourceTransactions.filter(t => {
      const dateKey = this.getLocalDateKey(t?.dateTime ?? t?.date ?? null);
      return dateKey === todayKey;
    });
    this.todayEntradas = this.todayTransactions.filter(t => this.normalizeTransactionType(t) === 'ENTRADA' && this.isCountableStatsMovement(t));
    this.todaySalidas = this.todayTransactions.filter(t => this.normalizeTransactionType(t) === 'SALIDA' && this.isCountableStatsMovement(t));
    this.todayCount = this.todayTransactions.length;
    this.entradasCount = this.todayEntradas.length;
    this.salidasCount = this.todaySalidas.length;
  }

  // Método para limpiar filtro de fecha
  clearDateFilter() {
    this.filterDateStart = '';
    this.filterDateEnd = '';
    this.applyFilters();
  }

  // Método público para aplicar filtros (llamado desde el template)
  public applyFilters() {
    this.applyTransactionFilters();
  }

  public applyHistoryFilters(): void {
    this.applyTransactionFilters();
  }

  public clearHistoryFilters(): void {
    this.historySearchTerm = '';
    this.historyFilterType = 'TODOS';
    this.historyFilterReason = 'TODOS';
    this.filterDateStart = '';
    this.filterDateEnd = '';
    this.applyTransactionFilters();
  }

  // =============== MÉTODOS DEL CARRITO ===============

  addToCart() {
    if (this.movement.productId === 0 || this.movement.quantity <= 0) {
      alert('Por favor selecciona un producto y cantidad válida');
      return;
    }

    if (!this.movement.reason || this.movement.reason.trim() === '') {
      alert('Por favor selecciona un motivo válido');
      return;
    }

    // Encontrar el producto en la lista para obtener su nombre y precio
    const product = this.products.find(p => p.id === this.movement.productId);
    if (!product) {
      alert('Producto no encontrado');
      return;
    }

    const editingIndex = this.editingCartItemIndex;
    const existingCartItem = editingIndex === null ? null : this.cartItems[editingIndex];

    // Crear o actualizar el item del carrito
    const cartItem = {
      tempId: existingCartItem?.tempId ?? Date.now() + Math.random(),
      productId: this.movement.productId,
      productName: product.name,
      type: this.movement.type,
      quantity: this.movement.quantity,
      reason: this.movement.reason,
      price: product.price,
      productImage: this.selectedProductForImage,
      paymentMethodConfigId: this.selectedPaymentMethod?.id || null,
      paymentMethodName: this.selectedPaymentMethod?.name || null,
      paymentMethodType: this.selectedPaymentMethod?.type || null,
      paymentMethod: this.selectedPaymentMethod ? { ...this.selectedPaymentMethod } : null
    };

    if (editingIndex === null) {
      this.cartItems.push(cartItem);
    } else {
      this.cartItems[editingIndex] = cartItem;
      this.editingCartItemIndex = null;
    }
    
    // Abrir carrito automáticamente
    this.showCart = true;

    // Limpiar formulario
    this.clearMovementProductSelection(this.selectedProductForImage);
    this.movement = { 
      type: this.movement.type, 
      productId: 0, 
      quantity: 1, 
      reason: this.movement.reason 
    };

    this.cdr.detectChanges();
  }

  editCartItem(index: number) {
    const cartItem = this.cartItems[index];
    if (!cartItem) {
      return;
    }

    if (this.editingCartItemIndex === index) {
      return;
    }

    if (this.editingCartItemIndex !== null && !confirm('¿Descartar los cambios no guardados de la edición actual?')) {
      return;
    }

    const product = this.products.find(item => item.id === cartItem.productId);
    if (!product) {
      alert('No se puede editar el producto porque ya no está disponible en el inventario.');
      return;
    }

    this.selectProductFromAutocomplete(product);
    this.movement.type = cartItem.type;
    this.updateAvailableReasons();
    this.movement.reason = cartItem.reason;
    this.movement.quantity = cartItem.quantity;
    this.movement.productId = cartItem.productId;

    if (this.availableLotes.some(lote => lote.id === cartItem.productId)) {
      this.selectedLoteId = cartItem.productId;
    }

    this.selectedPaymentMethod = cartItem.paymentMethod ? { ...cartItem.paymentMethod } : null;
    this.selectedPaymentMethodConfigId = this.selectedPaymentMethod?.id ?? null;
    this.editingCartItemIndex = index;
    this.showCart = true;
    this.cdr.detectChanges();

    if (window.innerWidth <= 768) {
      document.querySelector('.movement-form-card')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    }
  }

  cancelCartItemEdit() {
    if (this.editingCartItemIndex === null) {
      return;
    }

    this.editingCartItemIndex = null;
    this.clearMovementProductSelection(this.selectedProductForImage);
    this.movement = {
      type: this.movement.type,
      productId: 0,
      quantity: 1,
      reason: this.movement.reason
    };
    this.cdr.detectChanges();
  }

  removeFromCart(index: number) {
    if (this.editingCartItemIndex === index) {
      this.cancelCartItemEdit();
    } else if (this.editingCartItemIndex !== null && index < this.editingCartItemIndex) {
      this.editingCartItemIndex--;
    }

    this.cartItems.splice(index, 1);
    this.cdr.detectChanges();
  }

  clearCart() {
    if (confirm('¿Estás seguro de que deseas limpiar el carrito?')) {
      this.cartItems = [];
      this.cancelCartItemEdit();
      this.cdr.detectChanges();
    }
  }

  toggleCart() {
    this.showCart = !this.showCart;
    this.cdr.detectChanges();
  }

  registerAllMovements() {
    if (this.editingCartItemIndex !== null) {
      alert('Guarda o cancela la edición antes de registrar el carrito.');
      return;
    }

    if (this.cartItems.length === 0) {
      alert('El carrito está vacío. Agrega productos primero.');
      return;
    }

    if (!this.userId) {
      alert('Error: No se pudo identificar el usuario');
      return;
    }

    // Mostrar modal de forma de pago
    this.pendingCartRegistration = true;
    this.pendingQuickPurchase = false;
    this.quickPurchaseMovement = null;
    if (this.selectedPaymentMethod) {
      this.selectedPaymentMethodConfigId = this.selectedPaymentMethod.id;
      this.proceedWithRegistration();
      return;
    }
    this.paymentMethodModal.open();
  }

  quickPurchase() {
    if (this.editingCartItemIndex !== null) {
      alert('Guarda o cancela la edición antes de realizar una compra rápida.');
      return;
    }

    if (this.movement.productId === 0 || this.movement.quantity <= 0) {
      alert('Por favor selecciona un producto y cantidad válida');
      return;
    }

    if (!this.movement.reason || this.movement.reason.trim() === '') {
      alert('Por favor selecciona un motivo válido');
      return;
    }

    const product = this.products.find(p => p.id === this.movement.productId);
    if (!product) {
      alert('Producto no encontrado');
      return;
    }

    if (!this.userId) {
      alert('Error: No se pudo identificar el usuario');
      return;
    }

    this.quickPurchaseMovement = {
      productId: this.movement.productId,
      productName: product.name,
      type: this.movement.type,
      quantity: this.movement.quantity,
      reason: this.movement.reason,
      price: product.price,
      dateTime: null,
      paymentMethodConfigId: this.selectedPaymentMethod?.id || null,
      paymentMethodName: this.selectedPaymentMethod?.name || null
    };

    this.pendingQuickPurchase = true;
    this.pendingCartRegistration = false;

    if (this.selectedPaymentMethod) {
      this.selectedPaymentMethodConfigId = this.selectedPaymentMethod.id;
      this.proceedWithRegistration();
      return;
    }

    this.paymentMethodModal.open();
  }

  onPaymentMethodSelected(paymentMethod: PaymentMethodConfig) {
    this.selectedPaymentMethod = paymentMethod;
    this.selectedPaymentMethodConfigId = paymentMethod.id;
    if (this.pendingCartRegistration || this.pendingQuickPurchase) {
      this.proceedWithRegistration();
    }
  }

  restoreLastUsedPaymentMethod(methods: PaymentMethodConfig[]) {
    if (this.selectedPaymentMethod || !this.userId || !this.storeId) {
      return;
    }

    const storageKey = this.getLastUsedPaymentMethodStorageKey();
    const storedId = localStorage.getItem(storageKey);
    if (!storedId) {
      return;
    }

    const methodId = Number(storedId);
    const method = Number.isInteger(methodId) && methodId > 0
      ? methods.find(candidate => candidate.id === methodId)
      : undefined;

    if (!method) {
      localStorage.removeItem(storageKey);
      return;
    }

    this.selectedPaymentMethod = method;
    this.selectedPaymentMethodConfigId = method.id;
    this.cdr.markForCheck();
  }

  private rememberLastUsedPaymentMethod(paymentMethodConfigId: number | null | undefined) {
    if (!this.userId || !this.storeId || !paymentMethodConfigId || paymentMethodConfigId <= 0 || !Number.isInteger(paymentMethodConfigId)) {
      return;
    }

    localStorage.setItem(this.getLastUsedPaymentMethodStorageKey(), String(paymentMethodConfigId));
  }

  private getLastUsedPaymentMethodStorageKey(): string {
    return `${this.LAST_USED_PAYMENT_METHOD_KEY}_${this.userId}_${this.storeId}`;
  }

  clearPaymentMethodSelection() {
    this.selectedPaymentMethod = null;
    this.selectedPaymentMethodConfigId = null;
  }

  onPaymentSwipeStart(event: TouchEvent): void {
    this.paymentSwipeStartX = event.touches[0]?.clientX ?? null;
  }

  onPaymentSwipeEnd(event: TouchEvent): void {
    if (this.paymentSwipeStartX === null) {
      return;
    }

    const endX = event.changedTouches[0]?.clientX ?? this.paymentSwipeStartX;
    const distance = endX - this.paymentSwipeStartX;
    this.paymentSwipeStartX = null;

    if (Math.abs(distance) < 40) {
      return;
    }

    const methods = this.paymentMethodModal?.paymentMethods ?? [];
    if (methods.length < 2 || !this.selectedPaymentMethod) {
      return;
    }

    const currentIndex = methods.findIndex(method => method.id === this.selectedPaymentMethod?.id);
    if (currentIndex < 0) {
      return;
    }

    const nextIndex = distance < 0
      ? (currentIndex + 1) % methods.length
      : (currentIndex - 1 + methods.length) % methods.length;
    this.paymentSwipeAnimation = distance < 0 ? 'next' : 'previous';
    this.onPaymentMethodSelected(methods[nextIndex]);
    window.setTimeout(() => {
      this.paymentSwipeAnimation = '';
      this.cdr.detectChanges();
    }, 220);
  }

  private proceedWithRegistration() {
    if (this.selectedPaymentMethodConfigId === null || (!this.pendingCartRegistration && !this.pendingQuickPurchase)) {
      return;
    }

    const token = localStorage.getItem('token');
    if (!token) return;

    const headers = new HttpHeaders({
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    });

    const now = new Date();
    const timezoneOffset = now.getTimezoneOffset() * 60 * 1000;
    const localDateTime = new Date(now.getTime() - timezoneOffset).toISOString();

    if (this.pendingCartRegistration) {
      this.isRegisteringAllMovements = true;
      this.pendingCartRegistration = false;
      this.cdr.detectChanges();

      const transactionsToRegister = this.cartItems.map(item => ({
        productId: item.productId,
        type: item.type,
        quantity: item.quantity,
        reason: item.reason,
        dateTime: localDateTime,
        userId: this.userId,
        paymentMethodConfigId: item.paymentMethodConfigId || this.selectedPaymentMethodConfigId
      }));

      const optimisticTransactions = transactionsToRegister.map((trans, index) => ({
        id: Date.now() + index,
        ...trans,
        dateTime: localDateTime
      }));

      const originalTransactions = [...this.transactions];
      this.transactions.unshift(...optimisticTransactions);
      this.applyTransactionFilters();
      this.cdr.detectChanges();

      const originalStocks: { [key: number]: number } = {};
      this.cartItems.forEach(item => {
        const productIndex = this.products.findIndex(p => p.id === item.productId);
        if (productIndex !== -1) {
          originalStocks[item.productId] = this.products[productIndex].stock;
          this.products[productIndex].stock += item.type === 'ENTRADA' ? item.quantity : -item.quantity;
        }
      });
      this.refreshProductDisplayCaches();

      const batchRequest = { transactions: transactionsToRegister };

      console.log('Enviando batch:', batchRequest);

      this.http.post(`${this.apiTransactionsUrl}/batch`, batchRequest, { headers }).subscribe({
        next: (response: any) => {
          console.log('Respuesta del servidor:', response);
          const createdTransactions = Array.isArray(response) ? response : response.transactions || [];
          const registeredMovements = this.cartItems.length;
          const lastCartItem = this.cartItems[this.cartItems.length - 1];
          const lastProduct = lastCartItem?.productImage || this.products.find(product => product.id === lastCartItem?.productId) || null;
          this.rememberLastUsedPaymentMethod(transactionsToRegister[transactionsToRegister.length - 1]?.paymentMethodConfigId);
          const successMessage = registeredMovements === 1
            ? `${this.cartItems[0].type === 'ENTRADA' ? 'Entrada' : 'Salida'} registrada: ${this.cartItems[0].quantity} ${this.cartItems[0].productName}`
            : `${registeredMovements} movimientos registrados`;
          createdTransactions.forEach((createdTrans: any, index: number) => {
            const optIndex = this.transactions.findIndex(t => t.id === optimisticTransactions[index].id);
            if (optIndex !== -1) {
              this.transactions[optIndex] = createdTrans;
            }
          });

          this.sortTransactions();
          this.cartItems = [];
          this.showCart = false;
          this.isRegisteringAllMovements = false;
          this.updateAvailableReasons();
          this.clearMovementProductSelection(lastProduct);
          this.showMovementSuccess(successMessage);

          // Resincroniza con el servidor (stock autoritativo por lotes + historial ordenado/paginado)
          this.loadStoreProducts();
          this.loadTodayTransactions();
          if (this.historyLoaded) {
            this.loadTransactions(0);
          }

          this.cdr.detectChanges();
        },
        error: (err) => {
          console.error('Error registrando movimientos en lote:', err);
          console.error('Status:', err.status);
          console.error('Mensaje:', err.error?.message || err.statusText);
          this.transactions = originalTransactions;
          Object.keys(originalStocks).forEach(productIdStr => {
            const productId = parseInt(productIdStr);
            const productIndex = this.products.findIndex(p => p.id === productId);
            if (productIndex !== -1) {
              this.products[productIndex].stock = originalStocks[productId];
            }
          });
          this.applyTransactionFilters();
          this.refreshProductDisplayCaches();

          this.isRegisteringAllMovements = false;
          this.cdr.detectChanges();
          const errorMsg = err.error?.message || 'Error al registrar los movimientos. Inténtalo de nuevo.';
          alert(errorMsg);
        }
      });
    } else if (this.pendingQuickPurchase && this.quickPurchaseMovement) {
      this.isRegisteringQuickPurchase = true;
      this.pendingQuickPurchase = false;
      this.cdr.detectChanges();

      const transactionToRegister = {
        productId: this.quickPurchaseMovement.productId,
        type: this.quickPurchaseMovement.type,
        quantity: this.quickPurchaseMovement.quantity,
        reason: this.quickPurchaseMovement.reason,
        dateTime: localDateTime,
        userId: this.userId,
        paymentMethodConfigId: this.selectedPaymentMethodConfigId
      };

      const optimisticTransaction = {
        id: Date.now(),
        ...transactionToRegister
      };

      const originalTransactions = [...this.transactions];
      const originalStocks: { [key: number]: number } = {};
      const productIndex = this.products.findIndex(p => p.id === this.quickPurchaseMovement.productId);
      if (productIndex !== -1) {
        originalStocks[this.quickPurchaseMovement.productId] = this.products[productIndex].stock;
        this.products[productIndex].stock += this.quickPurchaseMovement.type === 'ENTRADA' ? this.quickPurchaseMovement.quantity : -this.quickPurchaseMovement.quantity;
      }

      this.transactions.unshift(optimisticTransaction);
      this.applyTransactionFilters();
      this.refreshProductDisplayCaches();

      this.http.post(`${this.apiTransactionsUrl}`, transactionToRegister, { headers }).subscribe({
        next: (createdTransaction: any) => {
          this.rememberLastUsedPaymentMethod(transactionToRegister.paymentMethodConfigId);
          const optIndex = this.transactions.findIndex(t => t.id === optimisticTransaction.id);
          if (optIndex !== -1) {
            this.transactions[optIndex] = createdTransaction;
          }

          const completedMovement = this.quickPurchaseMovement!;
          const lastProduct = this.selectedProductForImage;
          this.sortTransactions();
          this.isRegisteringQuickPurchase = false;
          this.quickPurchaseMovement = null;
          this.clearMovementProductSelection(lastProduct);
          this.showMovementSuccess(`${completedMovement.type === 'ENTRADA' ? 'Entrada' : 'Salida'} registrada: ${completedMovement.quantity} ${completedMovement.productName}`);

          // Resincroniza con el servidor (stock autoritativo por lotes + historial ordenado/paginado)
          this.loadStoreProducts();
          this.loadTodayTransactions();
          if (this.historyLoaded) {
            this.loadTransactions(0);
          }

          this.cdr.detectChanges();
        },
        error: (err) => {
          console.error('Error registrando compra rápida:', err);
          this.transactions = originalTransactions;
          this.applyTransactionFilters();
          if (productIndex !== -1) {
            this.products[productIndex].stock = originalStocks[this.quickPurchaseMovement.productId];
          }
          this.refreshProductDisplayCaches();

          this.isRegisteringQuickPurchase = false;
          this.quickPurchaseMovement = null;
          this.cdr.detectChanges();
          const errorMsg = err.error?.message || 'Error al registrar la compra rápida. Inténtalo de nuevo.';
          alert(errorMsg);
        }
      });
    }
  }

  registerMovement() {
    // Mantener el método original para compatibilidad
    this.addToCart();
  }

  private showMovementSuccess(message: string): void {
    this.movementSuccessMessage = message;
    if (this.movementSuccessTimeout !== null) {
      window.clearTimeout(this.movementSuccessTimeout);
    }
    this.movementSuccessTimeout = window.setTimeout(() => {
      this.movementSuccessMessage = '';
      this.movementSuccessTimeout = null;
      this.cdr.markForCheck();
    }, 2600);
  }

  deleteTransaction(transactionId: number) {
    if (!confirm('¿Estás seguro de que deseas eliminar este movimiento?')) {
      return;
    }

    const token = localStorage.getItem('token');
    if (!token) return;

    const headers = new HttpHeaders({
      'Authorization': `Bearer ${token}`
    });

    // Guardar el estado original para revertir si hay error
    const originalTransactions = [...this.transactions];
    const deletedTransaction = this.transactions.find(t => t.id === transactionId);

    // Eliminación optimista: remover de la lista inmediatamente
    this.transactions = this.transactions.filter(t => t.id !== transactionId);
    this.cdr.detectChanges();

    this.http.delete(`${this.apiTransactionsUrl}/${transactionId}`, { headers }).subscribe({
      next: () => {
        console.log('Transacción eliminada:', transactionId);
        this.loadTodayTransactions();
        // Recargar productos para actualizar stock después de eliminar
        this.loadStoreProducts();
        this.closeTransactionDetail();
        alert('Movimiento eliminado correctamente');
      },
      error: (err) => {
        console.error('Error eliminando transacción:', err);
        // Revertir eliminación optimista
        this.transactions = originalTransactions;
        this.cdr.detectChanges();
        const message = err?.error?.message || 'Error al eliminar el movimiento. Inténtalo de nuevo.';
        alert(message);
      }
    });
  }

  adjustStock() {
    const token = localStorage.getItem('token');
    if (!token) return;

    const headers = new HttpHeaders({
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    });

    const delta = this.movement.type === 'ENTRADA' ? this.movement.quantity : -this.movement.quantity;

    const body = {
      delta: delta,
      transactionType: this.movement.type,
      userId: 1
    };

    this.http.patch(`${this.apiProductsUrl}/${this.movement.productId}/adjust-stock`, body, { headers })
      .subscribe({
        next: () => {
          // Recargar productos para actualizar stock
          this.loadStoreProducts();
        },
        error: (err) => {
          console.error('Error ajustando stock:', err);
        }
      });
  }

  goBack() {
    this.router.navigate(['../'], { relativeTo: this.route });
  }

  openTransactionDetail(transaction: any) {
    this.selectedTransaction = transaction;
    this.transactionComment = '';
    this.showTransactionDetailModal = true;
    this.cdr.detectChanges();
    this.loadTransactionComment(transaction.id);
  }

  closeTransactionDetail() {
    this.showTransactionDetailModal = false;
    this.selectedTransaction = null;
    this.transactionComment = '';
    this.cdr.detectChanges();
  }

  openMovementProductsModal() {
    this.showMovementProductsModal = true;
    this.buildMovementProductsSummary();
    this.cdr.detectChanges();
  }

  closeMovementProductsModal() {
    this.showMovementProductsModal = false;
    this.cdr.detectChanges();
  }

  private buildMovementProductsSummary() {
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    this.movementDaySummaries = [
      { label: 'Hoy', date: today },
      { label: 'Ayer', date: yesterday }
    ].map(({ label, date }) => {
      const dateKey = this.getLocalDateKey(date);
      const [year, month, dayOfMonth] = dateKey.split('-');
      const summary = this.allDailyFlowHistory.find(day => day.date === dateKey);
      return {
        label: `${label} · ${dayOfMonth}/${month}/${year}`,
        entries: summary?.entries ?? 0,
        entryCost: summary?.entryCost ?? 0,
        sales: summary?.sales ?? 0,
        salesRevenue: summary?.salesRevenue ?? 0,
        salesCost: summary?.salesCost ?? 0,
        grossProfit: summary?.grossProfit ?? 0
      };
    });

    const summaryMap: { [key: number]: { productName: string; totalMovements: number; entradas: number; salidas: number; netQuantity: number; } } = {};

    this.todayTransactions.forEach(transaction => {
      const productId = transaction.productId;
      const productName = this.getProductName(productId);
      const type = String(transaction?.type ?? transaction?.transactionType ?? '').trim().toUpperCase();
      const quantity = Number(transaction?.quantity ?? 0);

      if (!summaryMap[productId]) {
        summaryMap[productId] = {
          productName,
          totalMovements: 0,
          entradas: 0,
          salidas: 0,
          netQuantity: 0
        };
      }

      summaryMap[productId].totalMovements += 1;
      if (type === 'ENTRADA') {
        summaryMap[productId].entradas += 1;
        summaryMap[productId].netQuantity += quantity;
      } else if (type === 'SALIDA') {
        summaryMap[productId].salidas += 1;
        summaryMap[productId].netQuantity -= quantity;
      }
    });

    this.movementProductsSummary = Object.values(summaryMap).sort((a, b) => b.totalMovements - a.totalMovements);
  }

  private loadTransactionComment(transactionId: number) {
    const token = localStorage.getItem('token');
    if (!token) {
      return;
    }

    const headers = new HttpHeaders({
      'Authorization': `Bearer ${token}`
    });

    this.http.get<any>(`${this.apiTransactionsUrl}/${transactionId}/comments`, { headers }).subscribe({
      next: (response) => {
        this.transactionComment = response?.comment || '';
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Error cargando comentario de movimiento:', err);
        this.transactionComment = '';
      }
    });
  }

  saveTransactionComment() {
    if (!this.selectedTransaction) {
      return;
    }

    const token = localStorage.getItem('token');
    if (!token) {
      alert('No se pudo identificar al usuario para guardar el comentario.');
      return;
    }

    const headers = new HttpHeaders({
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    });

    const body = { comment: this.transactionComment };
    this.http.post<any>(`${this.apiTransactionsUrl}/${this.selectedTransaction.id}/comments`, body, { headers }).subscribe({
      next: (response) => {
        this.transactionComment = response?.comment || '';
        const index = this.transactions.findIndex(t => t.id === this.selectedTransaction.id);
        if (index !== -1) {
          this.transactions[index] = { ...this.transactions[index], comment: this.transactionComment };
        }
        alert('Comentario guardado correctamente.');
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Error guardando comentario:', err);
        const message = err?.error?.message || 'Error al guardar el comentario. Inténtalo de nuevo.';
        alert(message);
      }
    });
  }

  getProductName(productId: number): string {
    if (this.productNameMap && this.productNameMap[productId]) {
      return this.productNameMap[productId];
    }
    const product = this.products.find(p => p.id === productId);
    return product ? product.name : 'Producto desconocido';
  }

  getTransactionPaymentMethodLabel(transaction: any): string {
    const config = transaction?.paymentMethod?.paymentMethodConfig;
    if (!config?.name) {
      return 'No especificado';
    }
    return config.type ? `${config.name} (${config.type})` : config.name;
  }

  getTransactionUnitPrice(transaction: any): number {
    return Number(transaction?.product?.price ?? 0);
  }

  getTransactionTotal(transaction: any): number {
    return this.getTransactionUnitPrice(transaction) * Number(transaction?.quantity ?? 0);
  }

  getTransactionUserName(transaction: any): string {
    return transaction?.user?.username || '-';
  }

  private get startOfToday(): Date {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return today;
  }

  private padDate(value: number): string {
    return String(value).padStart(2, '0');
  }

  private normalizeReason(reason: any): string {
    return String(reason ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toUpperCase();
  }

  private getLocalDateKey(value: string | Date | null | undefined): string {
    if (!value) {
      return '';
    }

    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return value;
    }

    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) {
      return '';
    }

    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  get totalExpensesForPeriod(): number {
    const matchesDateRange = (value: string | Date | null | undefined): boolean => {
      const dateKey = this.getLocalDateKey(value);
      return !!dateKey &&
        (!this.expenseFilterStartDate || dateKey >= this.expenseFilterStartDate) &&
        (!this.expenseFilterEndDate || dateKey <= this.expenseFilterEndDate);
    };

    return this.cashControlEntries
      .filter(entry => !entry.deleted && Number(entry.amount || 0) > 0 && matchesDateRange(entry.entryDate || entry.createdAt))
      .reduce((total, entry) => total + Number(entry.amount || 0), 0);
  }

  get storeExpensesForPeriod(): number {
    return this.expensesForOrigin('TIENDA');
  }

  get grossProfitExpensesForPeriod(): number {
    return this.expensesForOrigin('GANANCIA_BRUTA');
  }

  get availableProfitBalance(): number {
    return Number(this.cashControlSummary?.grossProfitMoney || 0) - this.grossProfitExpensesForPeriod;
  }

  private expensesForOrigin(origin: string): number {
    const matchesDateRange = (value: string | Date | null | undefined): boolean => {
      const dateKey = this.getLocalDateKey(value);
      return !!dateKey &&
        (!this.expenseFilterStartDate || dateKey >= this.expenseFilterStartDate) &&
        (!this.expenseFilterEndDate || dateKey <= this.expenseFilterEndDate);
    };

    return this.cashControlEntries
      .filter(entry => !entry.deleted && Number(entry.amount || 0) > 0 &&
        String(entry.moneyOrigin || '').toUpperCase() === origin &&
        matchesDateRange(entry.entryDate || entry.createdAt))
      .reduce((total, entry) => total + Number(entry.amount || 0), 0);
  }

  get storeMoneyAvailable(): number {
    const storeExpenses = this.cashControlEntries
      .filter(entry => !entry.deleted && String(entry.moneyOrigin || '').toUpperCase() === 'TIENDA')
      .reduce((total, entry) => total + Number(entry.amount || 0), 0);
    return Number(this.cashControlSummary?.storeMoney || 0) - storeExpenses;
  }

  get filteredManualExpenseEntries(): any[] {
    return this.cashControlEntries.filter(entry => {
      const dateKey = this.getLocalDateKey(entry.entryDate || entry.createdAt);
      const status = String(entry.status || '').trim().toUpperCase();
      const concept = String(entry.concept || '').trim().toUpperCase();
      const isManualSummaryChange = status === 'ACTUALIZACION_MANUAL' || concept === 'ACTUALIZACIÓN DE DINERO MANUAL' || concept === 'ACTUALIZACION DE DINERO MANUAL';
      const entryType = isManualSummaryChange ? 'AJUSTE_MANUAL' : String(entry.expenseType || '').trim().toUpperCase();
      return !entry.deleted && (Number(entry.amount || 0) > 0 || isManualSummaryChange) &&
        (this.expenseFilterType === 'TODOS' || entryType === this.expenseFilterType) &&
        (!this.expenseFilterStartDate || dateKey >= this.expenseFilterStartDate) &&
        (!this.expenseFilterEndDate || dateKey <= this.expenseFilterEndDate);
    });
  }

  isManualSummaryHistoryEntry(entry: any): boolean {
    const status = String(entry?.status || '').trim().toUpperCase();
    const concept = String(entry?.concept || '').trim().toUpperCase();
    return status === 'ACTUALIZACION_MANUAL' || concept === 'ACTUALIZACIÓN DE DINERO MANUAL' || concept === 'ACTUALIZACION DE DINERO MANUAL';
  }

  clearExpenseDateFilter(): void {
    this.expenseFilterStartDate = '';
    this.expenseFilterEndDate = '';
    this.expenseFilterType = 'TODOS';
  }

  toggleManualExpenseDateFilter(event: Event): void {
    event.stopPropagation();
    this.showManualExpenseDateFilter = !this.showManualExpenseDateFilter;
  }

  private normalizeTransactionType(transaction: any): string {
    return String(transaction?.type ?? transaction?.transactionType ?? '').trim().toUpperCase();
  }

  private isCountableStatsMovement(transaction: any): boolean {
    const type = this.normalizeTransactionType(transaction);
    const reason = this.normalizeReason(transaction?.reason ?? transaction?.transactionReason);

    if (type === 'ENTRADA') {
      return reason === 'COMPRA';
    }

    if (type === 'SALIDA') {
      return reason === 'VENTA';
    }

    return false;
  }

  get todayLabel(): string {
    const today = new Date();
    return `${this.padDate(today.getDate())}/${this.padDate(today.getMonth() + 1)}`;
  }

  // ===================== ADMINISTRATIVE COSTS METHODS =====================

  loadCashControlData() {
    if (!this.storeId) {
      return;
    }

    this.loadingCashControl = true;
    this.cashControlService.getEntries(this.storeId).subscribe({
      next: (entries) => {
        this.cashControlEntries = (entries || []).filter((entry) => !entry.deleted).sort((a, b) => {
          const dateA = new Date(a.entryDate || a.createdAt || 0).getTime();
          const dateB = new Date(b.entryDate || b.createdAt || 0).getTime();
          return dateB - dateA;
        });
        this.cashControlService.getSummary(this.storeId).subscribe({
          next: (summary) => {
            this.cashControlSummary = summary || {
              moneyReal: 0,
              moneyPhysical: 0,
              storeMoney: 0,
              grossProfitMoney: 0,
              totalExpenses: 0,
              balanceAvailable: 0,
              dailyFlowClosed: false
            };
            this.loadingCashControl = false;
            this.cdr.detectChanges();
          },
          error: () => {
            this.loadingCashControl = false;
            this.cashControlSummary = {
              moneyReal: 0,
              moneyPhysical: 0,
              storeMoney: 0,
              grossProfitMoney: 0,
              totalExpenses: 0,
              balanceAvailable: 0,
              dailyFlowClosed: false
            };
            this.cdr.detectChanges();
          }
        });
      },
      error: (err) => {
        console.error('Error cargando control de caja:', err);
        this.loadingCashControl = false;
        this.cdr.detectChanges();
      }
    });
  }

  toggleCashControlForm() {
    this.showCashControlForm = !this.showCashControlForm;
    if (!this.showCashControlForm) {
      this.cashControlForm = {
        concept: '',
        amount: 0,
        expenseType: 'GASTO_USUARIO',
        moneyOrigin: 'TIENDA',
        detail: '',
        responsibleName: '',
        entryDate: new Date().toISOString().slice(0, 10),
        verificationPassword: ''
      };
    }
  }

  createCashControlEntry() {
    if (!this.storeId) {
      alert('No se pudo identificar la tienda.');
      return;
    }
    if (!this.cashControlForm.concept || !this.cashControlForm.concept.trim()) {
      alert('Escribe el concepto del gasto.');
      return;
    }
    if (!this.cashControlForm.amount || Number(this.cashControlForm.amount) <= 0) {
      alert('El monto debe ser mayor que cero.');
      return;
    }
    const payload = {
      storeId: this.storeId,
      concept: this.cashControlForm.concept.trim(),
      amount: Number(this.cashControlForm.amount),
      expenseType: this.cashControlForm.expenseType,
      moneyOrigin: this.cashControlForm.moneyOrigin,
      detail: this.cashControlForm.detail?.trim() || '',
      responsibleName: this.cashControlForm.responsibleName?.trim() || this.userName || 'Usuario',
      entryDate: this.cashControlForm.entryDate,
      status: 'PAGADO'
    };

    this.cashControlService.createEntry(payload).subscribe({
      next: () => {
        this.toggleCashControlForm();
        this.loadCashControlData();
        alert('Gasto registrado correctamente.');
      },
      error: (err) => {
        const message = err?.error?.message || 'No se pudo guardar el gasto.';
        alert(message);
      }
    });
  }

  deleteCashControlEntry(entryId: number) {
    const confirmed = confirm('¿Seguro que quieres eliminar este registro manual?');
    if (!confirmed) {
      return;
    }

    this.cashControlService.deleteEntry(entryId).subscribe({
      next: () => {
        this.loadCashControlData();
        alert('Registro eliminado correctamente.');
      },
      error: (err) => {
        const message = err?.error?.message || 'No se pudo eliminar el registro.';
        alert(message);
      }
    });
  }

  openManualSummaryEditor() {
    this.manualSummaryForm = {
      storeMoney: Number(this.cashControlSummary?.storeMoney || 0),
      grossProfitMoney: Number(this.cashControlSummary?.grossProfitMoney || 0),
      moneyPhysical: Number(this.cashControlSummary?.moneyPhysical || 0),
      moneyReal: Number(this.cashControlSummary?.moneyReal || 0),
      verificationPassword: ''
    };
    this.showManualSummaryEditor = true;
  }

  closeManualSummaryEditor() {
    this.showManualSummaryEditor = false;
    this.manualSummaryForm.verificationPassword = '';
  }

  saveManualSummary() {
    if (!this.storeId) {
      alert('No se pudo identificar la tienda.');
      return;
    }
    if (!this.manualSummaryForm.verificationPassword || !this.manualSummaryForm.verificationPassword.trim()) {
      alert('Debes ingresar la contraseña de la tienda para guardar este dinero manual.');
      return;
    }

    this.cashControlService.updateSummary({
      storeId: this.storeId,
      storeMoney: Number(this.manualSummaryForm.storeMoney || 0),
      grossProfitMoney: Number(this.manualSummaryForm.grossProfitMoney || 0),
      moneyPhysical: Number(this.manualSummaryForm.moneyPhysical || 0),
      moneyReal: Number(this.manualSummaryForm.moneyReal || 0),
      verificationPassword: this.manualSummaryForm.verificationPassword.trim()
    }).subscribe({
      next: () => {
        this.closeManualSummaryEditor();
        this.loadCashControlData();
        this.cdr.detectChanges();
        alert('Dinero manual actualizado correctamente.');
      },
      error: (err) => {
        const message = err?.error?.message || 'No se pudo actualizar el dinero manual.';
        alert(message);
      }
    });
  }

  openDailyFlowHistory() {
    this.showDailyFlowHistoryModal = true;
    // Resetear a 3 días cuando se abre el modal
    this.dailyFlowDaysToShow = 3;
    // Siempre recarga las transacciones para asegurar que los movimientos nuevos se reflejen
    this.historyLoading = true;
    this.loadTransactions(0);
    this.cdr.detectChanges();
  }

  closeDailyFlowHistory() {
    this.showDailyFlowHistoryModal = false;
  }

  private updateDailyFlowHistory(): void {
    const map = new Map<string, {
      date: string;
      label: string;
      entries: number;
      entryCost: number;
      sales: number;
      salesRevenue: number;
      salesCost: number;
      grossProfit: number;
    }>();

    this.transactions.forEach((transaction) => {
      const reason = this.normalizeReason(transaction?.reason ?? transaction?.transactionReason);
      const date = this.getLocalDateKey(transaction?.dateTime ?? null);
      if (!date) {
        return;
      }

      const type = this.normalizeTransactionType(transaction);
      const quantity = Number(transaction?.quantity ?? 0);
      const unitCost = Number(transaction?.cost ?? transaction?.product?.cost ?? 0);
      const unitPrice = Number(transaction?.price ?? transaction?.product?.price ?? 0);
      const current = map.get(date) ?? {
        date,
        label: new Date(`${date}T12:00:00`).toLocaleDateString('es', {
          weekday: 'short',
          day: '2-digit',
          month: 'short'
        }),
        entries: 0,
        entryCost: 0,
        sales: 0,
        salesRevenue: 0,
        salesCost: 0,
        grossProfit: 0
      };

      if (type === 'ENTRADA') {
        current.entries += quantity;
        if (reason !== 'AJUSTE') {
          current.entryCost += quantity * unitCost;
        }
      }

      if (type === 'SALIDA' && reason === 'VENTA') {
        current.sales += quantity;
        current.salesRevenue += quantity * unitPrice;
        current.salesCost += quantity * unitCost;
        current.grossProfit += quantity * (unitPrice - unitCost);
      }

      map.set(date, current);
    });

    // Guardar todos los días ordenados
    this.allDailyFlowHistory = [...map.values()].sort((first, second) => first.date.localeCompare(second.date));

    // Mostrar solo los últimos N días
    this.updateDisplayedDailyFlow();

    if (this.showDailyFlowHistoryModal) {
      this.scrollDailyFlowHistoryToBottom();
    }
  }

  private updateDisplayedDailyFlow(): void {
    const totalDays = this.allDailyFlowHistory.length;
    const startIndex = Math.max(0, totalDays - this.dailyFlowDaysToShow);
    this.dailyFlowHistory = this.allDailyFlowHistory.slice(startIndex);
  }

  loadMoreDailyFlowDays(): void {
    this.dailyFlowDaysToShow += 3;
    this.updateDisplayedDailyFlow();
    // Esperar un frame para que Angular renderice antes de hacer scroll
    setTimeout(() => {
      this.scrollDailyFlowHistoryToBottom();
    }, 0);
  }

  private scrollDailyFlowHistoryToBottom(): void {
    setTimeout(() => {
      const element = this.dailyFlowHistoryList?.nativeElement;
      if (!element) {
        return;
      }
      element.scrollTop = element.scrollHeight;
    }, 0);
  }

  closeDailyFlow() {
    this.dailyFlowPassword = '';
    this.showDailyFlowPasswordModal = true;
  }

  cancelDailyFlowClosure() {
    this.showDailyFlowPasswordModal = false;
    this.dailyFlowPassword = '';
  }

  confirmDailyFlowClosure() {
    const password = this.dailyFlowPassword?.trim() || '';
    if (!password) {
      alert('Se requiere la contraseña para cerrar el flujo diario.');
      return;
    }

    const finalDate = new Date().toISOString().slice(0, 10);
    this.showDailyFlowPasswordModal = false;

    this.cashControlService.createEntry({
      storeId: this.storeId,
      concept: 'Cierre de flujo diario',
      amount: 0,
      expenseType: 'GASTO_USUARIO',
      moneyOrigin: 'TIENDA',
      detail: `Cierre de flujo de ${finalDate}`,
      responsibleName: this.userName || 'Usuario',
      entryDate: finalDate,
      verificationPassword: password,
      status: 'CERRADO'
    }).subscribe({
      next: () => {
        this.cashControlSummary.dailyFlowClosed = true;
        this.dailyFlowPassword = '';
        this.loadTransactions(0);
        this.loadCashControlData();
        this.updateDailyFlowHistory();
        alert('Flujo del día cerrado correctamente.');
      },
      error: (err) => {
        this.dailyFlowPassword = '';
        const message = err?.error?.message || 'No se pudo cerrar el flujo diario.';
        alert(message);
      }
    });
  }

  loadAdministrativeCosts() {
    const token = localStorage.getItem('token');
    if (!token) return;

    const headers = new HttpHeaders({
      'Authorization': `Bearer ${token}`
    });

    console.log('Cargando costos administrativos para storeId:', this.storeId);
    this.http.get<any[]>(`${this.apiAdminCostsUrl}/store/${this.storeId}`, { headers }).subscribe({
      next: (data) => {
        console.log('Costos administrativos cargados, total:', data?.length);
        this.administrativeCosts = data;
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Error cargando costos administrativos:', err);
      }
    });
  }

  loadAdministrativeCostMovements() {
    const token = localStorage.getItem('token');
    if (!token) return;

    const headers = new HttpHeaders({
      'Authorization': `Bearer ${token}`
    });

    console.log('Cargando movimientos administrativos para storeId:', this.storeId);
    this.loadingAdminCosts = true;
    this.http.get<any[]>(`${this.apiAdminCostMovementsUrl}/store/${this.storeId}`, { headers }).subscribe({
      next: (data) => {
        console.log('Movimientos administrativos cargados, total:', data?.length);
        this.adminCostMovements = data.sort((a, b) => new Date(b.dateTime).getTime() - new Date(a.dateTime).getTime());
        this.loadingAdminCosts = false;
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Error cargando movimientos administrativos:', err);
        this.loadingAdminCosts = false;
        this.cdr.detectChanges();
      }
    });
  }

  toggleAdminCostMovementForm() {
    this.showAdminCostMovementForm = !this.showAdminCostMovementForm;
    if (!this.showAdminCostMovementForm) {
      this.adminCostMovement = {
        administrativeCostId: 0,
        amountPaid: 0,
        type: 'PAGO',
        dateTime: new Date()
      };
    }
  }

  toggleProductsList() {
    this.showProductsList = !this.showProductsList;
  }

  openTodayEntriesModal() {
    this.showHistoryList = true;
    if (!this.historyLoaded) this.loadTransactions();
    this.showTodayEntriesModal = true;
  }

  closeTodayEntriesModal() {
    this.showTodayEntriesModal = false;
  }

  openTodaySalidasModal() {
    this.showHistoryList = true;
    if (!this.historyLoaded) this.loadTransactions();
    this.showTodaySalidasModal = true;
  }

  closeTodaySalidasModal() {
    this.showTodaySalidasModal = false;
  }

  openProductDescription(product: any) {
    if (!product?.id) {
      return;
    }

    const rootProduct = product.parentId
      ? this.products.find(item => item?.id === product.parentId)
      : product;

    this.selectedProductForDescription = rootProduct
      ? {
          ...rootProduct,
          displayName: rootProduct.name,
          displayStock: product.displayStock ?? product.stock,
          displayCost: product.displayCost ?? product.cost,
          displayPrice: product.displayPrice ?? product.price,
          cost: product.displayCost ?? product.cost ?? rootProduct.cost,
          price: product.displayPrice ?? product.price ?? rootProduct.price
        }
      : product;
    this.showProductDescriptionModal = true;
  }

  closeProductDescription() {
    this.showProductDescriptionModal = false;
    this.selectedProductForDescription = null;
  }

  refreshProductDescriptionData() {
    this.loadStoreProducts();
  }

  toggleHistoryList() {
    this.showHistoryList = !this.showHistoryList;
    localStorage.setItem(`movimientos-history-open-${this.storeId}`, String(this.showHistoryList));
    if (this.showHistoryList && !this.historyLoaded) this.loadTransactions();
  }

  private restoreHistoryState() {
    this.showHistoryList = false;
    if (!this.historyLoaded) this.loadTransactions();
  }

  onHistoryScroll(event: Event) {
    const element = event.target as HTMLElement;
    if (element.scrollHeight - element.scrollTop - element.clientHeight < 140 && this.historyHasMore) {
      this.loadTransactions(this.historyPage + 1);
    }
  }

  toggleAdminMovementsList() {
    this.showAdminMovementsList = !this.showAdminMovementsList;
  }

  createAdminCostMovement() {
    console.log('createAdminCostMovement iniciando, adminCostMovement:', this.adminCostMovement);
    if (this.adminCostMovement.administrativeCostId === 0 || this.adminCostMovement.amountPaid <= 0) {
      alert('Por favor selecciona un costo administrativo y monto válido');
      return;
    }

    if (!this.userId) {
      alert('Error: No se pudo identificar el usuario');
      return;
    }

    const token = localStorage.getItem('token');
    if (!token) return;

    const headers = new HttpHeaders({
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    });

    // Asegurar que now es un Date (el input datetime-local envía string)
    const now = new Date(this.adminCostMovement.dateTime);
    const timezoneOffset = now.getTimezoneOffset() * 60 * 1000; // Convertir a milisegundos
    const localDateTime = new Date(now.getTime() - timezoneOffset).toISOString();

    const movementData = {
      administrativeCostId: this.adminCostMovement.administrativeCostId,
      type: this.adminCostMovement.type,
      amountPaid: this.adminCostMovement.amountPaid,
      dateTime: localDateTime
    };

    console.log('Enviando movimiento administrativo:', movementData);
    // Actualización optimista: crear movimiento con ID temporal
    const optimisticMovement = {
      id: Date.now(),
      ...movementData,
      dateTime: new Date(movementData.dateTime)
    };
    console.log('Movimiento optimista:', optimisticMovement);
    this.adminCostMovements.unshift(optimisticMovement);
    this.cdr.detectChanges();
    const originalMovements = [...this.adminCostMovements];

    this.http.post(`${this.apiAdminCostMovementsUrl}`, movementData, { headers }).subscribe({
      next: (createdMovement: any) => {
        console.log('Movimiento administrativo creado:', createdMovement);
        // Reemplazar el movimiento optimista con el real
        const index = this.adminCostMovements.findIndex(m => m.id === optimisticMovement.id);
        if (index !== -1) {
          this.adminCostMovements[index] = createdMovement;
          // Re-ordenar después de reemplazar
          this.sortAdminCostMovements();
        }
        // Recargar también lista de costos para actualizar datos
        this.loadAdministrativeCosts();
        this.adminCostMovement = {
          administrativeCostId: 0,
          amountPaid: 0,
          type: 'PAGO',
          dateTime: new Date()
        };
        this.showAdminCostMovementForm = false;
        this.cdr.detectChanges();
        alert('Movimiento registrado correctamente');
      },
      error: (err) => {
        console.error('Error registrando movimiento administrativo:', err);
        // Revertir cambios optimistas
        this.adminCostMovements = originalMovements;
        this.cdr.detectChanges();
        alert('Error al registrar el movimiento. Inténtalo de nuevo.');
      }
    });
  }

  deleteAdminCostMovement(movementId: number) {
    if (confirm('¿Estás seguro de eliminar este movimiento?')) {
      const token = localStorage.getItem('token');
      if (!token) return;

      const headers = new HttpHeaders({
        'Authorization': `Bearer ${token}`
      });

      this.http.delete(`${this.apiAdminCostMovementsUrl}/${movementId}`, { headers }).subscribe({
        next: () => {
          this.loadAdministrativeCostMovements();
          alert('Movimiento eliminado correctamente');
        },
        error: (err) => {
          console.error('Error eliminando movimiento:', err);
          alert('Error al eliminar el movimiento');
        }
      });
    }
  }

  getAdminCostName(costId: number): string {
    const cost = this.administrativeCosts.find(c => c.id === costId);
    return cost ? cost.name : 'Costo desconocido';
  }

  // ===================== REPORTS METHODS =====================

  loadReports() {
    if (!this.storeId) return;

    this.reportLoading = true;
    this.reportService.getReportsByStore(this.storeId, this.currentPage, this.pageSize).subscribe({
      next: (response: any) => {
        this.reports = (response.content || response).map((report: any) => ({
          ...report,
          color: report.color || '#5856D6'
        }));
        this.totalPages = response.totalPages || Math.ceil(this.reports.length / this.pageSize);
        this.filteredReports = [...this.reports];
        this.reportLoading = false;
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Error cargando reportes:', err);
        this.reportLoading = false;
        this.cdr.detectChanges();
      }
    });
  }

  toggleReportForm() {
    this.showReportForm = !this.showReportForm;
    if (!this.showReportForm) {
      this.resetReportForm();
    }
  }

  resetReportForm() {
    this.title = '';
    this.description = '';
    this.reportDate = '';
    this.reportColor = '#5856D6';
    this.editingReportId = null;
  }

  submitReport() {
    if (!this.title || !this.description || !this.reportDate) {
      alert('Por favor completa todos los campos');
      return;
    }

    this.reportLoading = true;
    if (this.editingReportId) {
      this.reportService.updateReport(this.editingReportId, this.title, this.description, this.reportDate, this.reportColor)
        .subscribe({
          next: () => {
            this.loadReports();
            this.resetReportForm();
            this.showReportForm = false;
            this.reportLoading = false;
            this.cdr.detectChanges();
            alert('Reporte actualizado correctamente');
          },
          error: (err) => {
            console.error('Error actualizando reporte:', err);
            this.reportLoading = false;
            this.cdr.detectChanges();
            alert('Error al actualizar el reporte');
          }
        });
    } else {
      this.reportService.createReport(this.storeId, this.title, this.description, this.reportDate, this.reportColor)
        .subscribe({
          next: () => {
            this.loadReports();
            this.resetReportForm();
            this.showReportForm = false;
            this.reportLoading = false;
            this.cdr.detectChanges();
            alert('Reporte creado correctamente');
          },
          error: (err) => {
            console.error('Error creando reporte:', err);
            this.reportLoading = false;
            this.cdr.detectChanges();
            alert('Error al crear el reporte');
          }
        });
    }
  }

  getReportStyle(report: Report): { [key: string]: string } {
    const color = /^#[0-9A-Fa-f]{6}$/.test(report.color || '') ? report.color! : '#5856D6';
    const lightColor = this.lightenHexColor(color, 10);
    return {
      backgroundColor: color,
      backgroundImage: `linear-gradient(135deg, ${color} 0%, ${lightColor} 100%)`,
      borderTop: `4px solid ${color}`
    };
  }

  private lightenHexColor(hex: string, percent: number): string {
    const cleanedHex = hex.replace('#', '');
    const num = parseInt(cleanedHex, 16);
    const r = (num >> 16) & 0xFF;
    const g = (num >> 8) & 0x00FF;
    const b = num & 0x0000FF;
    const amount = Math.max(0, Math.min(100, percent)) / 100;
    const mix = (channel: number) => Math.round(channel + (255 - channel) * amount);

    return `rgb(${mix(r)}, ${mix(g)}, ${mix(b)})`;
  }

  deleteReport(reportId: number) {
    if (confirm('¿Estás seguro de que deseas eliminar este reporte?')) {
      this.reportService.deleteReport(reportId).subscribe({
        next: () => {
          this.loadReports();
          alert('Reporte eliminado correctamente');
        },
        error: (err) => {
          console.error('Error eliminando reporte:', err);
          alert('Error al eliminar el reporte');
        }
      });
    }
  }

  toggleFilters() {
    this.showFilters = !this.showFilters;
  }

  onSearchChange() {
    this.applyReportFilters();
  }

  applyDateFilter() {
    this.currentPage = 0;
    this.applyReportFilters();
  }

  private applyReportFilters() {
    this.filteredReports = this.reports.filter(report => {
      const matchesSearch = !this.searchQuery ||
        report.title.toLowerCase().includes(this.searchQuery.toLowerCase()) ||
        report.description.toLowerCase().includes(this.searchQuery.toLowerCase());

      const reportDate = new Date(report.reportDate);
      const startDate = this.filterStartDate ? new Date(this.filterStartDate) : null;
      const endDate = this.filterEndDate ? new Date(this.filterEndDate) : null;

      let matchesDateRange = true;
      if (startDate) {
        startDate.setHours(0, 0, 0, 0);
        matchesDateRange = reportDate >= startDate;
      }
      if (endDate && matchesDateRange) {
        endDate.setHours(23, 59, 59, 999);
        matchesDateRange = reportDate <= endDate;
      }

      return matchesSearch && matchesDateRange;
    });

    this.totalPages = Math.ceil(this.filteredReports.length / this.pageSize);
    if (this.currentPage >= this.totalPages) {
      this.currentPage = Math.max(0, this.totalPages - 1);
    }
  }

  resetFilters() {
    // Reset transaction filters
    this.searchTerm = '';
    this.startDate = '';
    this.endDate = '';
    this.applyTransactionFilters();
    
    // Reset report filters
    this.searchQuery = '';
    this.filterStartDate = '';
    this.filterEndDate = '';
    this.currentPage = 0;
    this.filteredReports = [...this.reports];
    this.totalPages = Math.ceil(this.filteredReports.length / this.pageSize);
  }

  nextPage() {
    if (this.currentPage < this.totalPages - 1) {
      this.currentPage++;
    }
  }

  previousPage() {
    if (this.currentPage > 0) {
      this.currentPage--;
    }
  }

  get paginatedReports(): Report[] {
    const start = this.currentPage * this.pageSize;
    const end = start + this.pageSize;
    return this.filteredReports.slice(start, end);
  }
}
