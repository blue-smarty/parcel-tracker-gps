package com.parceltracker.controller;

import com.parceltracker.service.BookingRouteService;
import com.parceltracker.service.PublicQuoteRateLimiter;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class BookingRouteController {
    private final BookingRouteService routes;
    private final PublicQuoteRateLimiter rateLimiter;

    public BookingRouteController(BookingRouteService routes, PublicQuoteRateLimiter rateLimiter) {
        this.routes = routes;
        this.rateLimiter = rateLimiter;
    }

    record RouteRequest(String origin, String destination) {}

    @PostMapping("/api/booking-route")
    public BookingRouteService.RouteResult route(@RequestBody RouteRequest request, HttpServletRequest servletRequest) {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !authentication.isAuthenticated()
                || authentication instanceof AnonymousAuthenticationToken) {
            rateLimiter.check(servletRequest.getRemoteAddr());
        }
        return routes.route(request.origin(), request.destination());
    }
}
