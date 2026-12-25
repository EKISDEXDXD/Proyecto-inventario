import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { LotesService } from '../../services/lotes.service';
import { LotesModalComponent } from './lotes-modal.component';

describe('LotesModalComponent', () => {
  let component: LotesModalComponent;
  let fixture: ComponentFixture<LotesModalComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LotesModalComponent],
      providers: [
        {
          provide: LotesService,
          useValue: {
            getLotesByProductId: () => of([]),
            activateLote: () => of({}),
            setActiveForSale: () => of({}),
            deleteLote: () => of({}),
            createLote: () => of({})
          }
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(LotesModalComponent);
    component = fixture.componentInstance;
    component.mainProduct = { name: 'Producto raíz' };
  });

  it('should fill the lote name and description from the root product name', () => {
    component.useMainProductName('name');
    component.useMainProductName('description');

    expect(component.newLoteForm.name).toBe('Producto raíz');
    expect(component.newLoteForm.description).toBe('Producto raíz');
  });

  it('should preserve manually entered values when focusing the fields', () => {
    component.newLoteForm.name = 'Lote personalizado';
    component.newLoteForm.description = 'Descripción personalizada';

    component.useMainProductName('name');
    component.useMainProductName('description');

    expect(component.newLoteForm.name).toBe('Lote personalizado');
    expect(component.newLoteForm.description).toBe('Descripción personalizada');
  });
});
