package com.ecommerce.order.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
public class WebConfig implements WebMvcConfigurer {

    private final OrderProperties properties;

    public WebConfig(OrderProperties properties) {
        this.properties = properties;
    }

    @Override
    public void addCorsMappings(CorsRegistry registry) {
        registry.addMapping("/**")
                .allowedOrigins(properties.corsOrigins().toArray(new String[0]))
                .allowedMethods("GET", "POST", "OPTIONS")
                .exposedHeaders("X-Request-Id");
    }
}
