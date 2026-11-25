import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { LotesService } from '../../services/lotes.service';
import { PromotionDesignModalComponent } from './promotion-design-modal.component';

describe('PromotionDesignModalComponent', () => {
  let component: PromotionDesignModalComponent;
  let fixture: ComponentFixture<PromotionDesignModalComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PromotionDesignModalComponent],
      providers: [
        {
          provide: LotesService,
          useValue: { getLotesByProductId: () => of([]) }
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(PromotionDesignModalComponent);
    component = fixture.componentInstance;
  });

  it('should fill and preserve editable fields for one selected product', () => {
    component.products = [{
      id: 1,
      name: 'Cerveza',
      description: 'Cerveza lager en botella'
    }];

    component.useSelectedProductName();
    component.useSelectedProductDescription();

    expect(component.promotionName).toBe('Cerveza');
    expect(component.promotionDescription).toBe('Cerveza lager en botella');

    component.promotionName = 'Combo personalizado';
    component.promotionDescription = 'Descripción personalizada';
    component.useSelectedProductName();
    component.useSelectedProductDescription();

    expect(component.promotionName).toBe('Combo personalizado');
    expect(component.promotionDescription).toBe('Descripción personalizada');
  });

  it('should not fill the fields when multiple products are selected', () => {
    component.products = [
      { id: 1, name: 'Cerveza', description: 'Cerveza lager' },
      { id: 2, name: 'Snack', description: 'Snack salado' }
    ];

    component.useSelectedProductName();
    component.useSelectedProductDescription();

    expect(component.promotionName).toBe('');
    expect(component.promotionDescription).toBe('');
  });
});
