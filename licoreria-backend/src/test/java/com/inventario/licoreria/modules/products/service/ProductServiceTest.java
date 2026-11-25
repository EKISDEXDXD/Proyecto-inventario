package com.inventario.licoreria.modules.products.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import com.inventario.licoreria.modules.dashboard.service.DashboardSummaryService;
import com.inventario.licoreria.modules.inventory.model.Transaction;
import com.inventario.licoreria.modules.inventory.repository.TransactionRepository;
import com.inventario.licoreria.modules.products.dto.ProductDetailsUpdateDTO;
import com.inventario.licoreria.modules.products.model.Product;
import com.inventario.licoreria.modules.products.repository.ProductRepository;
import com.inventario.licoreria.modules.store.model.Store;
import com.inventario.licoreria.modules.store.service.StoreService;
import com.inventario.licoreria.modules.users.model.User;

@ExtendWith(MockitoExtension.class)
class ProductServiceTest {

    @Mock
    private ProductRepository productRepository;

    @Mock
    private StoreService storeService;

    @Mock
    private TransactionRepository transactionRepository;

    @Mock
    private DashboardSummaryService dashboardSummaryService;

    @InjectMocks
    private ProductService productService;

    @Test
    void updateDetailsChangesOnlyNameAndDescriptionForProductWithTransactions() {
        User manager = new User();
        manager.setUsername("manager");

        Store store = new Store();
        store.setId(4L);
        store.setManager(manager);

        Product product = new Product();
        product.setId(12L);
        product.setName("Producto anterior");
        product.setDescription("Descripción anterior");
        product.setCost(new BigDecimal("5.25"));
        product.setPrice(new BigDecimal("9.50"));
        product.setStock(17);
        product.setInitialStock(20);
        product.setStore(store);
        product.setTransactions(List.of(new Transaction()));

        when(productRepository.findById(12L)).thenReturn(Optional.of(product));
        when(productRepository.save(any(Product.class))).thenAnswer(invocation -> invocation.getArgument(0));

        ProductDetailsUpdateDTO details = new ProductDetailsUpdateDTO();
        details.setName("Producto actualizado");
        details.setDescription("Nueva descripción");

        Product updated = productService.updateDetails(12L, details, "manager");

        assertEquals("Producto actualizado", updated.getName());
        assertEquals("Nueva descripción", updated.getDescription());
        assertEquals(new BigDecimal("5.25"), updated.getCost());
        assertEquals(new BigDecimal("9.50"), updated.getPrice());
        assertEquals(17, updated.getStock());
        assertEquals(20, updated.getInitialStock());
        verifyNoInteractions(transactionRepository);
    }
}
