package com.inventario.licoreria.modules.products.dto;

import jakarta.validation.constraints.NotBlank;

public class ProductDetailsUpdateDTO {

    @NotBlank(message = "El nombre del producto es requerido")
    private String name;

    @NotBlank(message = "La descripción del producto es requerida")
    private String description;

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getDescription() {
        return description;
    }

    public void setDescription(String description) {
        this.description = description;
    }
}
