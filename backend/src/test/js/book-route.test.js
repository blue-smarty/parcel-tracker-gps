const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

class Element {
  constructor() {
    this.value = '';
    this.hidden = false;
    this.disabled = false;
    this.listeners = {};
    this.children = [];
  }
  addEventListener(type, handler) { (this.listeners[type] ||= []).push(handler); }
  dispatch(type) { for (const handler of this.listeners[type] || []) handler({ preventDefault() {} }); }
  dispatchEvent(event) { this.dispatch(event.type); }
  setAttribute() {}
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  querySelector() { return new Element(); }
}

async function setup(routeRequest, speed = 'SAME_DAY', checkoutHandler = null) {
  const elements = new Map();
  const byId = id => {
    if (!elements.has(id)) elements.set(id, new Element());
    return elements.get(id);
  };
  const document = {
    getElementById: byId,
    createElement: () => new Element(),
    querySelector: selector => selector.includes('speed') ? { value: speed } : new Element()
  };
  const maps = [];
  const bookings = [];
  const checkouts = [];
  const redirects = [];
  const storage = new Map();
  const sessionStorage = {
    getItem: key => storage.get(key) || null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key)
  };
  const PP = {
    byId, money: String, estimatePrice: () => 10,
    chargeableWeight: (pricing, items) => items.reduce((sum, item) => sum + item.weight * item.quantity, 0),
    serviceLevelName: String, showServiceTargets() {},
    setMessage: (id, message) => { byId(id).textContent = message; }, signOut() {},
    requireRole: async () => ({ name: 'Customer', username: 'customer' }),
    customerTracking: { initialize() {}, refresh: async () => {} },
    api: async (url, options) => {
      if (url === '/api/booking-route') return routeRequest(JSON.parse(options.body));
      if (url === '/api/payments/config') return { enabled: !!checkoutHandler, live: false };
      if (url === '/api/payments/checkout') {
        const request = JSON.parse(options.body);
        checkouts.push(request);
        return checkoutHandler(request);
      }
      if (url === '/api/address-book') return [{ id: 'a1', label: 'Home', address: 'Saved address' }];
      if (url === '/api/operational-settings') return {
        maxItemsPerBooking: 200, maxPackageLines: 10, maxQuantityPerItem: 20,
        maxItemWeightKg: 10000, maxDimensionCm: 10000, timeZone: 'Australia/Melbourne',
        maxScheduleDaysAhead: 30, bookingCutoff: '17:00', deliveryWindows: ['08:00-10:00', '10:00-12:00']
      };
      if (url === '/api/parcels') {
        bookings.push(JSON.parse(options.body));
        return { trackingNumber: 'TRK-1', estimatedPrice: 10 };
      }
      return { baseFee: 5, perKmRate: 1.2, perKgRate: 0.5, sameDayMultiplier: 1.75 };
    },
    drawMap: (...args) => maps.push(args)
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../../main/resources/static/book.js'), 'utf8'),
    { document, PP, console, Event, sessionStorage,
      crypto: { randomUUID: () => '8af2ef41-862b-47b6-a844-24bc74b343fe' },
      window: { location: { assign: url => redirects.push(url) } } });
  await new Promise(resolve => setImmediate(resolve));
  byId('pickupAddress').value = 'Pickup';
  byId('deliveryAddress').value = 'Destination';
  return { byId, maps, bookings, checkouts, redirects };
}

const response = {
  distanceMeters: 12345, durationSeconds: 1500,
  straightLineDistanceKm: 11,
  points: [{ latitude: 51.5, longitude: -0.1 }, { latitude: 51.6, longitude: -0.2 }]
};

test('calculates the route, updates distance and clears it when an address changes', async () => {
  const { byId, maps } = await setup(async request => {
    assert.equal(request.origin, 'Pickup');
    assert.equal(request.destination, 'Destination');
    return response;
  });

  byId('calculateRouteButton').dispatch('click');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(byId('routeDistance').textContent, '12.3 km');
  assert.match(byId('routeSummary').textContent, /25 min/);
  assert.equal(maps.length, 1);
  byId('deliveryAddress').dispatch('input');
  assert.equal(byId('routeDistance').textContent, 'Not calculated');
  assert.equal(byId('routeMap').hidden, true);
});

test('ignores a pending route after the user edits an address', async () => {
  let resolveRoute;
  const { byId, maps } = await setup(() => new Promise(resolve => { resolveRoute = resolve; }));
  byId('calculateRouteButton').dispatch('click');
  byId('deliveryAddress').value = 'New destination';
  byId('deliveryAddress').dispatch('input');
  resolveRoute(response);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(byId('routeDistance').textContent, 'Not calculated');
  assert.equal(maps.length, 0);
  assert.equal(byId('calculateRouteButton').disabled, false);
});

test('selecting a saved address invalidates a previously calculated route', async () => {
  const { byId } = await setup(async () => response);
  assert.equal(byId('savedDeliveryAddress').children[0].textContent, 'Home — Saved address');
  byId('calculateRouteButton').dispatch('click');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(byId('routeDistance').textContent, '12.3 km');
  byId('savedDeliveryAddress').value = 'Saved address';
  byId('savedDeliveryAddress').dispatch('change');
  assert.equal(byId('deliveryAddress').value, 'Saved address');
  assert.equal(byId('routeDistance').textContent, 'Not calculated');
});

test('reports lookup errors without retaining an old distance', async () => {
  const { byId } = await setup(async () => { throw new Error('Unavailable'); });
  byId('calculateRouteButton').dispatch('click');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(byId('routeDistance').textContent, 'Not calculated');
  assert.match(byId('routeSummary').textContent, /Unavailable/);
});

test('requires a current calculated route before submitting a booking', async () => {
  const { byId, bookings } = await setup(async () => response);
  byId('itemTiles').children[0].children[0].dispatch('click');
  byId('recipientName').value = 'Recipient';
  byId('builderForm').dispatch('submit');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(bookings.length, 0);
  assert.match(byId('builderMessage').textContent, /Calculate the driving route/);

  byId('calculateRouteButton').dispatch('click');
  await new Promise(resolve => setImmediate(resolve));
  byId('builderForm').dispatch('submit');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(bookings.length, 1);
  assert.equal(bookings[0].distanceKm, 12.3);
  assert.equal(bookings[0].straightLineDistanceKm, 11);
  assert.deepEqual(bookings[0].items, [{ weight: 0.5, length: 32, width: 23, height: 2, quantity: 1 }]);

  byId('deliveryAddress').value = 'Different address';
  byId('builderForm').dispatch('submit');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(bookings.length, 1);
  assert.match(byId('builderMessage').textContent, /current addresses/);
});

test('books an on-demand service without scheduled delivery fields', async () => {
  const { byId, bookings } = await setup(async () => response, 'EXPRESS');
  byId('itemTiles').children[0].children[0].dispatch('click');
  byId('recipientName').value = 'Recipient';
  byId('calculateRouteButton').dispatch('click');
  await new Promise(resolve => setImmediate(resolve));
  byId('builderForm').dispatch('submit');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(bookings[0].deliverySpeed, 'EXPRESS');
  assert.equal(Object.hasOwn(bookings[0], 'scheduledDate'), false);
  assert.equal(Object.hasOwn(bookings[0], 'scheduledWindow'), false);
});

test('includes selected scheduled delivery date and window in a customer booking', async () => {
  const { byId, bookings } = await setup(async () => response);
  byId('itemTiles').children[0].children[0].dispatch('click');
  byId('recipientName').value = 'Recipient';
  byId('calculateRouteButton').dispatch('click');
  await new Promise(resolve => setImmediate(resolve));
  byId('bookingTiming').value = 'SCHEDULED';
  byId('scheduledDate').value = '2026-11-25';
  byId('scheduledWindow').value = '10:00-12:00';
  byId('builderForm').dispatch('submit');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(bookings[0].scheduledDate, '2026-11-25');
  assert.equal(bookings[0].scheduledWindow, '10:00-12:00');
});

test('retries a failed card checkout using the same booking request ID', async () => {
  let attempts = 0;
  const { byId, bookings, checkouts, redirects } = await setup(async () => response, 'GENERAL', () => {
    if (++attempts === 1) throw new Error('Connection interrupted');
    return { parcelId: 'parcel-1', url: 'https://checkout.stripe.com/test' };
  });
  byId('paymentChoice').value = 'STRIPE';
  byId('itemTiles').children[0].children[0].dispatch('click');
  byId('recipientName').value = 'Recipient';
  byId('calculateRouteButton').dispatch('click');
  await new Promise(resolve => setImmediate(resolve));
  byId('builderForm').dispatch('submit');
  await new Promise(resolve => setImmediate(resolve));
  assert.match(byId('builderMessage').textContent, /Connection interrupted/);
  byId('builderForm').dispatch('submit');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(checkouts.length, 2);
  assert.equal(checkouts[0].requestId, checkouts[1].requestId);
  assert.equal(checkouts[0].booking.paymentMethod, 'STRIPE');
  assert.equal(bookings.length, 0);
  assert.deepEqual(redirects, ['https://checkout.stripe.com/test']);
});
