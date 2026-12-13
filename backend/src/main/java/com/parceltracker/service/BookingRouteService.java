package com.parceltracker.service;

import tools.jackson.databind.JsonNode;
import java.net.URI;
import java.util.ArrayList;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.util.UriComponentsBuilder;

@Service
public class BookingRouteService {
    private final RestTemplate restTemplate;
    private final String apiKey;

    public BookingRouteService(RestTemplate addressLookupRestTemplate,
            @Value("${parcel.tomtom.api-key:}") String apiKey) {
        this.restTemplate = addressLookupRestTemplate;
        this.apiKey = apiKey.trim();
    }

    public record Point(double latitude, double longitude) {}
    public record RouteResult(double distanceMeters, double durationSeconds, double straightLineDistanceKm,
            List<Point> points) {}

    public RouteResult route(String originValue, String destinationValue) {
        String origin = address(originValue);
        String destination = address(destinationValue);
        if (apiKey.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Route lookup is not configured.");
        }
        try {
            Point start = geocode(origin);
            Point end = geocode(destination);
            String locations = start.latitude() + "," + start.longitude() + ":"
                    + end.latitude() + "," + end.longitude();
            URI uri = UriComponentsBuilder.fromUriString("https://api.tomtom.com")
                    .pathSegment("routing", "1", "calculateRoute", "{locations}", "json")
                    .queryParam("key", "{key}").queryParam("travelMode", "car")
                    .buildAndExpand(locations, apiKey).encode().toUri();
            JsonNode response = restTemplate.getForObject(uri, JsonNode.class);
            JsonNode route = response == null ? null : response.path("routes").path(0);
            JsonNode summary = route == null ? null : route.path("summary");
            if (summary == null || !summary.path("lengthInMeters").isNumber()
                    || !summary.path("travelTimeInSeconds").isNumber()
                    || summary.path("lengthInMeters").asDouble() < 0
                    || summary.path("travelTimeInSeconds").asDouble() < 0) {
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Route provider returned an invalid response.");
            }
            List<Point> points = new ArrayList<>();
            for (JsonNode leg : route.path("legs")) {
                for (JsonNode point : leg.path("points")) {
                    points.add(point(point, "latitude", "longitude"));
                }
            }
            if (points.size() < 2) {
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Route provider returned an invalid route.");
            }
            return new RouteResult(summary.path("lengthInMeters").asDouble(),
                    summary.path("travelTimeInSeconds").asDouble(), straightLineDistanceKm(start, end), points);
        } catch (RestClientException error) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Route lookup is temporarily unavailable.");
        }
    }

    private Point geocode(String address) {
        URI uri = UriComponentsBuilder.fromUriString("https://api.tomtom.com")
                .pathSegment("search", "2", "geocode", "{address}.json")
                .queryParam("key", "{key}").queryParam("limit", 1)
                .buildAndExpand(address, apiKey).encode().toUri();
        JsonNode response = restTemplate.getForObject(uri, JsonNode.class);
        JsonNode results = response == null ? null : response.path("results");
        if (results == null || !results.isArray()) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Address provider returned an invalid response.");
        }
        if (results.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "An address could not be found.");
        }
        return point(results.path(0).path("position"), "lat", "lon");
    }

    private static Point point(JsonNode value, String latitudeName, String longitudeName) {
        JsonNode latitude = value.path(latitudeName);
        JsonNode longitude = value.path(longitudeName);
        if (!latitude.isNumber() || !longitude.isNumber()
                || !Double.isFinite(latitude.asDouble()) || !Double.isFinite(longitude.asDouble())
                || Math.abs(latitude.asDouble()) > 90 || Math.abs(longitude.asDouble()) > 180) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Route provider returned invalid coordinates.");
        }
        return new Point(latitude.asDouble(), longitude.asDouble());
    }

    private static double straightLineDistanceKm(Point start, Point end) {
        double startLatitude = Math.toRadians(start.latitude());
        double endLatitude = Math.toRadians(end.latitude());
        double latitudeDelta = endLatitude - startLatitude;
        double longitudeDelta = Math.toRadians(end.longitude() - start.longitude());
        double haversine = Math.sin(latitudeDelta / 2) * Math.sin(latitudeDelta / 2)
                + Math.cos(startLatitude) * Math.cos(endLatitude)
                * Math.sin(longitudeDelta / 2) * Math.sin(longitudeDelta / 2);
        return 2 * 6371.0088 * Math.asin(Math.sqrt(Math.min(1, haversine)));
    }

    private static String address(String value) {
        if (value == null || value.isBlank() || value.trim().length() > 255) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Enter addresses of up to 255 characters.");
        }
        return value.trim();
    }
}
