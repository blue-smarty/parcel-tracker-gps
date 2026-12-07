import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  KeyboardAvoidingView,
  Linking,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import MapView, { Marker, UrlTile } from 'react-native-maps';
import Svg, { Path } from 'react-native-svg';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CourierApi, NetworkError } from './src/courierApi';
import { OfflineQueue } from './src/offlineQueue';
import { StaffApi, type StaffCourier, type StaffIdentity, type StaffRole } from './src/staffApi';

type Delivery = Record<string, unknown> & {
  id: string | number;
  status?: string;
};

type Coordinate = {
  latitude: number;
  longitude: number;
};

const API_URL = process.env.EXPO_PUBLIC_API_URL ||
  (Platform.OS === 'android' ? 'http://10.0.2.2:8080' : 'http://127.0.0.1:8080');
const LOCATION_STATUSES = new Set(['PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY']);
const STATUS_LABELS: Record<string, string> = {
  CREATED: 'Created',
  ACCEPTED: 'Accepted',
  PICKED_UP: 'Picked up',
  IN_TRANSIT: 'In transit',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
  FAILED: 'Failed',
};

export default function App() {
  const [api] = useState(() => new CourierApi(API_URL, new OfflineQueue()));
  const [staffApi] = useState(() => new StaffApi(API_URL));
  const [courierId, setCourierId] = useState<string | null>(null);
  const [staffIdentity, setStaffIdentity] = useState<StaffIdentity | null>(null);
  const [loginRole, setLoginRole] = useState<'COURIER' | StaffRole>('COURIER');
  const [courierInput, setCourierInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [staffCouriers, setStaffCouriers] = useState<StaffCourier[]>([]);
  const [position, setPosition] = useState<Coordinate | null>(null);
  const [queued, setQueued] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const [proofParcel, setProofParcel] = useState<Delivery | null>(null);
  const locationSubscription = useRef<Location.LocationSubscription | null>(null);
  const lastPosition = useRef<Coordinate | null>(null);
  const deliveriesRef = useRef<Delivery[]>([]);

  useEffect(() => {
    deliveriesRef.current = deliveries;
  }, [deliveries]);

  const publishPosition = useCallback(async (nextPosition: Coordinate) => {
    lastPosition.current = nextPosition;
    setPosition(nextPosition);
    for (const parcel of deliveriesRef.current) {
      if (!LOCATION_STATUSES.has(String(parcel.status))) continue;
      try {
        await api.updateLocation(String(parcel.id), nextPosition.latitude, nextPosition.longitude);
      } catch (error) {
        if (error instanceof NetworkError) {
          setQueued(await api.queue.length());
          setMessage('Location update saved securely and will sync when online.');
        } else {
          setMessage(`Location update failed: ${String(error)}`);
        }
      }
    }
  }, [api]);

  const refresh = useCallback(async () => {
    try {
      await api.flushQueue();
    } catch (error) {
      if (!(error instanceof NetworkError)) throw error;
    }

    let updated: Delivery[];
    try {
      updated = await api.deliveries() as Delivery[];
    } catch (error) {
      if (!(error instanceof NetworkError)) throw error;
      setMessage('Offline. Previously loaded deliveries remain available.');
      setQueued(await api.queue.length());
      return;
    }
    deliveriesRef.current = updated;
    setDeliveries(updated);
    setMessage(null);
    setQueued(await api.queue.length());
    if (lastPosition.current) await publishPosition(lastPosition.current);
  }, [api, publishPosition]);

  const refreshStaff = useCallback(async () => {
    const [updated, couriers] = await Promise.all([staffApi.parcels(), staffApi.couriers()]);
    setDeliveries(updated as Delivery[]);
    setStaffCouriers(couriers);
    setMessage(null);
  }, [staffApi]);

  const startLocationUpdates = useCallback(async () => {
    const servicesEnabled = await Location.hasServicesEnabledAsync();
    if (!servicesEnabled) {
      setMessage('Turn on location services to share delivery GPS.');
      return;
    }
    let permission = await Location.getForegroundPermissionsAsync();
    if (permission.status !== 'granted') permission = await Location.requestForegroundPermissionsAsync();
    if (permission.status !== 'granted') {
      setMessage('Location permission is needed to share delivery GPS.');
      return;
    }

    locationSubscription.current?.remove();
    locationSubscription.current = await Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.High,
        distanceInterval: 10,
        timeInterval: 10000,
      },
      (location) => {
        void publishPosition({
          latitude: location.coords.latitude,
          longitude: location.coords.longitude,
        }).catch((error) => setMessage(String(error)));
      },
    );
    try {
      const location = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      await publishPosition({
        latitude: location.coords.latitude,
        longitude: location.coords.longitude,
      });
    } catch {
      setMessage('Location is enabled, but the device could not provide an initial position.');
    }
  }, [publishPosition]);

  useEffect(() => {
    let mounted = true;
    void (async () => {
      try {
        const restoredStaff = await staffApi.restoreCredentials();
        if (!mounted) return;
        if (restoredStaff) {
          await api.signOut();
          setStaffIdentity(restoredStaff);
          setCourierInput(restoredStaff.username);
          setLoginRole(restoredStaff.role);
          await refreshStaff();
          return;
        }
        await api.restoreCredentials();
        if (!mounted || !api.signedInCourierId) return;
        const restoredId = api.signedInCourierId;
        setCourierId(restoredId);
        setCourierInput(restoredId);
        await refresh();
        await startLocationUpdates();
      } catch (error) {
        if (mounted) setMessage(String(error));
      }
    })();
    return () => {
      mounted = false;
      locationSubscription.current?.remove();
    };
  }, [api, staffApi, refresh, refreshStaff, startLocationUpdates]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      void (async () => {
        try {
          if (staffIdentity) {
            await refreshStaff();
          } else if (api.signedInCourierId) {
            await refresh();
            await startLocationUpdates();
          }
        } catch (error) {
          setMessage(String(error));
        }
      })();
    });
    return () => subscription.remove();
  }, [api, refresh, refreshStaff, staffIdentity, startLocationUpdates]);

  const signIn = async () => {
    setBusy(true);
    setMessage(null);
    try {
      if (loginRole === 'COURIER') {
        await staffApi.signOut();
        await api.signIn(courierInput, passwordInput);
        const signedInId = api.signedInCourierId;
        if (!signedInId) throw new Error('Sign-in did not establish a courier session.');
        setCourierId(signedInId);
        setCourierInput(signedInId);
        setStaffIdentity(null);
        setPasswordInput('');
        await refresh();
        await startLocationUpdates();
      } else {
        await api.signOut();
        const identity = await staffApi.signIn(courierInput, passwordInput, loginRole);
        setStaffIdentity(identity);
        setCourierInput(identity.username);
        setCourierId(null);
        setPasswordInput('');
        await refreshStaff();
      }
    } catch (error) {
      setMessage(String(error));
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    try {
      if (staffIdentity) {
        await staffApi.signOut();
        await api.signOut();
        setStaffIdentity(null);
        setStaffCouriers([]);
      } else {
        locationSubscription.current?.remove();
        locationSubscription.current = null;
        await api.signOut();
      }
    } catch (error) {
      setMessage(`Could not sign out: ${String(error)}`);
      return;
    }
    setCourierId(null);
    setDeliveries([]);
    deliveriesRef.current = [];
    lastPosition.current = null;
    setPosition(null);
    setQueued(0);
    setMessage(null);
    setShowMap(false);
  };

  const runStaffMutation = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      await refreshStaff();
    } catch (error) {
      setMessage(String(error));
    } finally {
      setBusy(false);
    }
  };

  const runMutation = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      await refresh();
    } catch (error) {
      if (error instanceof NetworkError) {
        setQueued(await api.queue.length());
        setMessage('Saved securely and will sync when online.');
      } else {
        setMessage(String(error));
      }
    } finally {
      setBusy(false);
    }
  };

  const navigate = async (parcel: Delivery) => {
    const latitude = parseCoordinate(parcel.destinationLatitude);
    const longitude = parseCoordinate(parcel.destinationLongitude);
    const destination = latitude !== null && longitude !== null
      ? `${latitude},${longitude}`
      : encodeURIComponent(String(parcel.destination ?? ''));
    const url = `https://www.google.com/maps/dir/?api=1&destination=${destination}`;
    try {
      await Linking.openURL(url);
    } catch {
      setMessage('Could not open the maps app.');
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      if (staffIdentity) await refreshStaff();
      else await refresh();
    } catch (error) {
      setMessage(String(error));
    } finally {
      setRefreshing(false);
    }
  };

  if (showMap && courierId) {
    return (
      <MapScreen
        deliveries={deliveries}
        position={position}
        onBack={() => setShowMap(false)}
      />
    );
  }

  return (
    <SafeAreaView style={styles.page}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.headerEyebrow}>PARCEL TRACKER</Text>
          <Text style={styles.headerTitle}>{staffIdentity ? 'Staff operations' : 'Courier deliveries'}</Text>
        </View>
        {courierId || staffIdentity ? (
          <View style={styles.headerActions}>
            {courierId ? (
              <Pressable style={styles.headerButton} onPress={() => setShowMap(true)} accessibilityLabel="Open delivery map">
                <Text style={styles.headerButtonText}>Map</Text>
              </Pressable>
            ) : null}
            <Pressable style={styles.headerButton} onPress={() => void signOut()} accessibilityLabel="Sign out">
              <Text style={styles.headerButtonText}>Sign out</Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      {staffIdentity ? (
        <StaffWorkspace
          identity={staffIdentity}
          parcels={deliveries}
          couriers={staffCouriers}
          message={message}
          disabled={busy}
          refreshing={refreshing}
          onRefresh={() => void onRefresh()}
          onAssign={(parcelId, courierIdValue) => void runStaffMutation(
            () => staffApi.assignCourier(parcelId, courierIdValue),
          )}
        />
      ) : courierId ? (
        <ScrollView
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} tintColor={colors.primary} />}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.summary}>
            <Text style={styles.summaryText}>Courier {courierId}</Text>
            <Text style={styles.queueBadge}>Queued {queued}</Text>
          </View>
          <Message message={message} />
          {deliveries.length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyTitle}>No deliveries assigned</Text>
              <Text style={styles.emptyText}>Pull down to check for new delivery assignments.</Text>
            </View>
          ) : deliveries.map((parcel) => (
            <DeliveryCard
              key={String(parcel.id)}
              parcel={parcel}
              disabled={busy}
              onAccept={(accepted) => void runMutation(() => api.accept(String(parcel.id), accepted))}
              onStatus={(status) => void runMutation(() => api.setStatus(String(parcel.id), status))}
              onNavigate={() => void navigate(parcel)}
              onComplete={() => setProofParcel(parcel)}
            />
          ))}
          {busy ? <ActivityIndicator style={styles.busyIndicator} color={colors.primary} /> : null}
        </ScrollView>
      ) : (
        <KeyboardAvoidingView
          style={styles.signInArea}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.signInCard}>
            <Text style={styles.signInTitle}>{loginRole === 'COURIER' ? 'Sign in to your route' : 'Sign in to operations'}</Text>
            <Text style={styles.signInIntro}>
              {loginRole === 'COURIER'
                ? 'Use the courier ID and password provided by your dispatcher.'
                : 'Use your administrator or dispatcher account.'}
            </Text>
            <View style={styles.roleChoices}>
              {([
                ['COURIER', 'Courier'],
                ['DISPATCHER', 'Dispatcher'],
                ['ADMIN', 'Admin'],
              ] as const).map(([role, label]) => (
                <Pressable
                  key={role}
                  accessibilityRole="button"
                  accessibilityState={{ selected: loginRole === role }}
                  onPress={() => setLoginRole(role)}
                  style={[styles.roleChoice, loginRole === role && styles.selectedRoleChoice]}
                >
                  <Text style={[styles.roleChoiceText, loginRole === role && styles.selectedRoleChoiceText]}>{label}</Text>
                </Pressable>
              ))}
            </View>
            <TextInput
              autoCapitalize="none"
              autoCorrect={false}
              editable={!busy}
              onChangeText={setCourierInput}
              placeholder={loginRole === 'COURIER' ? 'Courier ID' : 'Username'}
              placeholderTextColor={colors.muted}
              returnKeyType="next"
              style={styles.input}
              value={courierInput}
            />
            <TextInput
              autoCapitalize="none"
              editable={!busy}
              onChangeText={setPasswordInput}
              onSubmitEditing={() => void signIn()}
              placeholder="Password"
              placeholderTextColor={colors.muted}
              returnKeyType="go"
              secureTextEntry
              style={styles.input}
              value={passwordInput}
            />
            <ActionButton label={busy ? 'Signing in…' : 'Sign in'} onPress={() => void signIn()} disabled={busy} />
            <Message message={message} />
          </View>
        </KeyboardAvoidingView>
      )}

      <ProofSheet
        visible={proofParcel !== null}
        onClose={() => setProofParcel(null)}
        onSubmit={(proof) => {
          const parcel = proofParcel;
          setProofParcel(null);
          if (parcel) void runMutation(() => api.complete(String(parcel.id), proof));
        }}
      />
    </SafeAreaView>
  );
}

function StaffWorkspace({
  identity,
  parcels,
  couriers,
  message,
  disabled,
  refreshing,
  onRefresh,
  onAssign,
}: {
  identity: StaffIdentity;
  parcels: Delivery[];
  couriers: StaffCourier[];
  message: string | null;
  disabled: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  onAssign: (parcelId: string, courierId: string) => void;
}) {
  const [filter, setFilter] = useState<'ACTIVE' | 'ALL' | 'UNASSIGNED'>('ACTIVE');
  const activeParcels = parcels.filter(parcel => !['DELIVERED', 'FAILED'].includes(String(parcel.status)));
  const unassignedParcels = parcels.filter(parcel =>
    String(parcel.status) === 'CREATED' && !hasText(parcel.courierId));
  const visibleParcels = filter === 'ALL'
    ? parcels
    : filter === 'UNASSIGNED'
      ? unassignedParcels
      : activeParcels;

  return (
    <ScrollView
      contentContainerStyle={styles.listContent}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.summary}>
        <Text style={styles.summaryText}>{identity.name} · {identity.role === 'ADMIN' ? 'Administrator' : 'Dispatcher'}</Text>
        <Text style={styles.queueBadge}>{couriers.length} couriers</Text>
      </View>
      <View style={styles.staffMetrics}>
        <View style={styles.staffMetric}>
          <Text style={styles.staffMetricValue}>{activeParcels.length}</Text>
          <Text style={styles.staffMetricLabel}>Active</Text>
        </View>
        <View style={styles.staffMetric}>
          <Text style={styles.staffMetricValue}>{unassignedParcels.length}</Text>
          <Text style={styles.staffMetricLabel}>Needs courier</Text>
        </View>
      </View>
      <Message message={message} />
      <View style={styles.filterChoices}>
        {([
          ['ACTIVE', `Active (${activeParcels.length})`],
          ['UNASSIGNED', `Unassigned (${unassignedParcels.length})`],
          ['ALL', `All (${parcels.length})`],
        ] as const).map(([value, label]) => (
          <Pressable
            key={value}
            accessibilityRole="button"
            accessibilityState={{ selected: filter === value }}
            onPress={() => setFilter(value)}
            style={[styles.filterButton, filter === value && styles.selectedFilterButton]}
          >
            <Text style={[styles.filterButtonText, filter === value && styles.selectedFilterButtonText]}>{label}</Text>
          </Pressable>
        ))}
      </View>
      {visibleParcels.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyTitle}>No deliveries in this view</Text>
          <Text style={styles.emptyText}>Pull down to refresh the operations queue.</Text>
        </View>
      ) : visibleParcels.map(parcel => (
        <StaffParcelCard
          key={String(parcel.id)}
          parcel={parcel}
          couriers={couriers}
          disabled={disabled}
          onAssign={courierId => onAssign(String(parcel.id), courierId)}
        />
      ))}
      {disabled ? <ActivityIndicator style={styles.busyIndicator} color={colors.primary} /> : null}
    </ScrollView>
  );
}

function StaffParcelCard({
  parcel,
  couriers,
  disabled,
  onAssign,
}: {
  parcel: Delivery;
  couriers: StaffCourier[];
  disabled: boolean;
  onAssign: (courierId: string) => void;
}) {
  const assignedCourier = hasText(parcel.courierId) ? String(parcel.courierId) : '';
  const [courierId, setCourierId] = useState(assignedCourier);

  useEffect(() => setCourierId(assignedCourier), [assignedCourier]);

  return (
    <View style={styles.deliveryCard}>
      <View style={styles.cardHeading}>
        <View style={styles.cardTitleWrap}>
          <Text style={styles.trackingNumber}>{String(parcel.trackingNumber ?? parcel.id)}</Text>
          <Text style={styles.recipient}>To {String(parcel.recipient ?? 'recipient')}</Text>
        </View>
        <Text style={styles.statusBadge}>{STATUS_LABELS[String(parcel.status)] ?? String(parcel.status ?? 'Unknown')}</Text>
      </View>
      {['GENERAL', 'EXPRESS', 'DIRECT'].includes(String(parcel.deliverySpeed)) ? (
        <Detail label="Service" value={String(parcel.deliverySpeed)} />
      ) : null}
      {hasText(parcel.pickupAddress) ? <Detail label="Pickup" value={String(parcel.pickupAddress)} /> : null}
      <Detail label="Delivery" value={String(parcel.destination ?? '')} />
      <Detail label="Courier" value={assignedCourier || 'Unassigned'} />
      {parcel.targetDeadline != null ? <Detail label="Target" value={formatTarget(parcel.targetDeadline)} /> : null}
      <Text style={styles.fieldLabel}>Assign courier</Text>
      <TextInput
        accessibilityLabel={`Courier ID for ${String(parcel.trackingNumber ?? parcel.id)}`}
        autoCapitalize="none"
        autoCorrect={false}
        editable={!disabled}
        onChangeText={setCourierId}
        placeholder="Enter a provisioned courier ID"
        placeholderTextColor={colors.muted}
        style={styles.input}
        value={courierId}
      />
      {couriers.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.courierChoices}>
          {couriers.map(courier => (
            <Pressable
              key={courier.courierId}
              disabled={disabled}
              onPress={() => setCourierId(courier.courierId)}
              style={[styles.courierChoice, courierId === courier.courierId && styles.selectedCourierChoice]}
            >
              <Text style={[styles.courierChoiceText, courierId === courier.courierId && styles.selectedCourierChoiceText]}>
                {courier.courierId}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : (
        <Text style={styles.emptyText}>No courier accounts are available.</Text>
      )}
      <View style={styles.cardActions}>
        <ActionButton
          label={assignedCourier ? 'Reassign courier' : 'Assign courier'}
          disabled={disabled || !courierId.trim() || courierId.trim() === assignedCourier}
          onPress={() => onAssign(courierId.trim())}
        />
      </View>
    </View>
  );
}

function DeliveryCard({
  parcel,
  disabled,
  onAccept,
  onStatus,
  onNavigate,
  onComplete,
}: {
  parcel: Delivery;
  disabled: boolean;
  onAccept: (accepted: boolean) => void;
  onStatus: (status: string) => void;
  onNavigate: () => void;
  onComplete: () => void;
}) {
  const id = String(parcel.id);
  const status = String(parcel.status ?? '');
  const nextStatus: Record<string, string> = {
    CREATED: 'PICKED_UP',
    ACCEPTED: 'PICKED_UP',
    PICKED_UP: 'IN_TRANSIT',
    IN_TRANSIT: 'OUT_FOR_DELIVERY',
  };

  return (
    <View style={styles.deliveryCard}>
      <View style={styles.cardHeading}>
        <View style={styles.cardTitleWrap}>
          <Text style={styles.trackingNumber}>{String(parcel.trackingNumber ?? id)}</Text>
          <Text style={styles.recipient}>To {String(parcel.recipient ?? 'recipient')}</Text>
        </View>
        <Text style={styles.statusBadge}>{STATUS_LABELS[status] ?? status}</Text>
      </View>
      {['GENERAL', 'EXPRESS', 'DIRECT'].includes(String(parcel.deliverySpeed)) ? (
        <Detail label="Service" value={String(parcel.deliverySpeed)} />
      ) : null}
      {parcel.targetDeadline != null ? (
        <Detail label="Target" value={formatTarget(parcel.targetDeadline)} />
      ) : parcel.targetStart === 'PICKUP' && parcel.targetMinutes != null ? (
        <Detail label="Target" value={`${String(parcel.targetMinutes)} minutes after pickup`} />
      ) : null}
      {hasText(parcel.pickupAddress) ? <Detail label="Pickup" value={String(parcel.pickupAddress)} /> : null}
      {hasText(parcel.customerContact) ? <Detail label="Sender contact" value={String(parcel.customerContact)} /> : null}
      <Detail label="Delivery" value={String(parcel.destination ?? '')} />

      <View style={styles.cardActions}>
        {status === 'CREATED' ? (
          <>
            <ActionButton label="Accept" onPress={() => onAccept(true)} disabled={disabled} />
            <ActionButton label="Reject" kind="secondary" onPress={() => onAccept(false)} disabled={disabled} />
          </>
        ) : nextStatus[status] ? (
          <ActionButton
            label={`Mark ${nextStatus[status].replaceAll('_', ' ').toLowerCase()}`}
            onPress={() => onStatus(nextStatus[status])}
            disabled={disabled}
          />
        ) : null}
        <ActionButton label="Navigate" kind="secondary" onPress={onNavigate} disabled={disabled} />
        {status === 'OUT_FOR_DELIVERY' ? (
          <ActionButton label="Complete delivery" onPress={onComplete} disabled={disabled} />
        ) : null}
      </View>
    </View>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <Text style={styles.detail}>
      <Text style={styles.detailLabel}>{label}: </Text>
      {value}
    </Text>
  );
}

function ActionButton({
  label,
  onPress,
  disabled = false,
  kind = 'primary',
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  kind?: 'primary' | 'secondary';
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.actionButton,
        kind === 'secondary' ? styles.secondaryButton : styles.primaryButton,
        disabled && styles.disabledButton,
      ]}
    >
      <Text style={[styles.actionButtonText, kind === 'secondary' && styles.secondaryButtonText]}>{label}</Text>
    </Pressable>
  );
}

function Message({ message }: { message: string | null }) {
  return message ? (
    <View style={styles.messageBox}>
      <Text style={styles.messageText}>{message}</Text>
    </View>
  ) : null;
}

function MapScreen({
  deliveries,
  position,
  onBack,
}: {
  deliveries: Delivery[];
  position: Coordinate | null;
  onBack: () => void;
}) {
  const destinations = deliveries.flatMap((parcel) => {
    const latitude = parseCoordinate(parcel.destinationLatitude);
    const longitude = parseCoordinate(parcel.destinationLongitude);
    if (latitude === null || longitude === null || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
      return [];
    }
    return [{
      key: String(parcel.id),
      coordinate: { latitude, longitude },
      label: String(parcel.trackingNumber ?? parcel.id ?? 'Delivery'),
    }];
  });
  const center = position ?? destinations[0]?.coordinate ?? { latitude: 0, longitude: 0 };
  const region = {
    ...center,
    latitudeDelta: position || destinations.length ? 0.08 : 100,
    longitudeDelta: position || destinations.length ? 0.08 : 100,
  };

  return (
    <SafeAreaView style={styles.mapPage}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <Pressable onPress={onBack} style={styles.backButton}>
          <Text style={styles.headerButtonText}>‹  Deliveries</Text>
        </Pressable>
        <Text style={styles.mapHeaderTitle}>Delivery map</Text>
        <View style={styles.headerSpacer} />
      </View>
      <MapView style={styles.map} initialRegion={region} mapType="none">
        <UrlTile urlTemplate="https://tile.openstreetmap.org/{z}/{x}/{y}.png" maximumZ={19} />
        {destinations.map((destination) => (
          <Marker key={destination.key} coordinate={destination.coordinate} title={destination.label} pinColor="#e46d42" />
        ))}
        {position ? <Marker coordinate={position} title="You" pinColor={colors.primary} /> : null}
      </MapView>
      <Text style={styles.attribution}>© OpenStreetMap contributors</Text>
    </SafeAreaView>
  );
}

function ProofSheet({
  visible,
  onClose,
  onSubmit,
}: {
  visible: boolean;
  onClose: () => void;
  onSubmit: (proof: Record<string, unknown>) => void;
}) {
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [barcode, setBarcode] = useState('');
  const [note, setNote] = useState('');
  const [photoBase64, setPhotoBase64] = useState<string | null>(null);
  const [strokes, setStrokes] = useState<number[][][]>([]);
  const [signatureSize, setSignatureSize] = useState({ width: 0, height: 0 });
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) {
      setBarcode('');
      setNote('');
      setPhotoBase64(null);
      setStrokes([]);
      setScanning(false);
      setError(null);
    }
  }, [visible]);

  const panResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: (event) => {
      const point = [event.nativeEvent.locationX, event.nativeEvent.locationY];
      setStrokes((current) => [...current, [point]]);
    },
    onPanResponderMove: (event) => {
      const point = [event.nativeEvent.locationX, event.nativeEvent.locationY];
      setStrokes((current) => {
        if (!current.length) return [[point]];
        const next = [...current];
        next[next.length - 1] = [...next[next.length - 1], point];
        return next;
      });
    },
  }), []);

  const scanBarcode = async () => {
    try {
      if (!cameraPermission?.granted) {
        const result = await requestCameraPermission();
        if (!result.granted) {
          setError('Camera permission is needed to scan a barcode.');
          return;
        }
      }
      setError(null);
      setScanning(true);
    } catch (cause) {
      setError(`Could not request camera permission: ${String(cause)}`);
    }
  };

  const takePhoto = async () => {
    setError(null);
    try {
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        base64: true,
        quality: 0.7,
        allowsEditing: false,
      });
      if (!result.canceled && result.assets[0]?.base64) setPhotoBase64(result.assets[0].base64);
    } catch (cause) {
      setError(`Could not capture photo: ${String(cause)}`);
    }
  };

  const submit = () => {
    if (strokes.flat().length < 2 && !barcode.trim() && !photoBase64) {
      setError('Add a signature, scan a barcode, or take a photo.');
      return;
    }
    setSaving(true);
    const signature = strokes.flatMap((stroke, index) => index ? [null, ...stroke] : stroke);
    onSubmit({
      ...(signature.length ? { recipientSignature: JSON.stringify(signature) } : {}),
      ...(barcode.trim() ? { barcode: barcode.trim() } : {}),
      ...(note.trim() ? { dropOffNote: note.trim() } : {}),
      ...(photoBase64 ? { photoBase64 } : {}),
    });
    setSaving(false);
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} presentationStyle="pageSheet">
      {scanning ? (
        <View style={styles.scannerPage}>
          <Text style={styles.proofTitle}>Scan parcel barcode</Text>
          {!cameraPermission?.granted ? (
            <Text style={styles.bodyText}>Camera permission is required to scan.</Text>
          ) : (
            <CameraView
              style={styles.camera}
              barcodeScannerSettings={{ barcodeTypes: ['qr', 'ean13', 'code128', 'upc_a'] }}
              onBarcodeScanned={(event) => {
                setBarcode(event.data);
                setScanning(false);
              }}
            />
          )}
          <ActionButton label="Cancel scan" kind="secondary" onPress={() => setScanning(false)} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.proofContent} keyboardShouldPersistTaps="handled">
          <View style={styles.proofHeading}>
            <View>
              <Text style={styles.proofTitle}>Proof of delivery</Text>
              <Text style={styles.bodyText}>Sign below, scan a barcode, or take a drop-off photo.</Text>
            </View>
            <Pressable onPress={onClose} style={styles.closeButton}>
              <Text style={styles.closeButtonText}>Close</Text>
            </Pressable>
          </View>
          <View
            {...panResponder.panHandlers}
            onLayout={(event) => setSignatureSize(event.nativeEvent.layout)}
            style={styles.signaturePad}
          >
            <Svg width={signatureSize.width} height={signatureSize.height}>
              {strokes.map((stroke, index) => (
                <Path
                  key={index}
                  d={stroke.map(([x, y], pointIndex) => `${pointIndex ? 'L' : 'M'} ${x} ${y}`).join(' ')}
                  stroke={colors.ink}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
              ))}
            </Svg>
            {!strokes.length ? <Text style={styles.signatureHint}>Sign here</Text> : null}
          </View>
          <Pressable onPress={() => setStrokes([])} style={styles.clearButton}>
            <Text style={styles.clearButtonText}>Clear signature</Text>
          </Pressable>
          <Text style={styles.fieldLabel}>Barcode (optional)</Text>
          <View style={styles.barcodeRow}>
            <TextInput
              autoCapitalize="none"
              onChangeText={setBarcode}
              placeholder="Enter barcode"
              placeholderTextColor={colors.muted}
              style={[styles.input, styles.barcodeInput]}
              value={barcode}
            />
            <ActionButton label="Scan" kind="secondary" onPress={() => void scanBarcode()} />
          </View>
          <TextInput
            onChangeText={setNote}
            placeholder="Drop-off note (optional)"
            placeholderTextColor={colors.muted}
            style={styles.input}
            value={note}
          />
          <ActionButton label={photoBase64 ? 'Photo ready · Retake' : 'Take drop-off photo'} kind="secondary" onPress={() => void takePhoto()} />
          <Message message={error} />
          <ActionButton label={saving ? 'Preparing…' : 'Submit proof'} disabled={saving} onPress={submit} />
        </ScrollView>
      )}
    </Modal>
  );
}

function parseCoordinate(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function formatTarget(value: unknown): string {
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString();
}

function hasText(value: unknown): boolean {
  return typeof value === 'string' && value.trim().length > 0;
}

const colors = {
  primary: '#2555a6',
  primaryDark: '#173b79',
  ink: '#1e293b',
  muted: '#718096',
  surface: '#ffffff',
  canvas: '#f3f6fb',
  border: '#dce4ef',
  danger: '#a33434',
};

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.canvas },
  mapPage: { flex: 1, backgroundColor: colors.canvas },
  header: {
    minHeight: 88,
    paddingTop: 0,
    paddingHorizontal: 18,
    paddingBottom: 14,
    backgroundColor: colors.primaryDark,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerText: { flex: 1 },
  headerEyebrow: { color: '#b7c9e7', fontSize: 10, fontWeight: '700', letterSpacing: 1.6 },
  headerTitle: { color: '#fff', fontSize: 21, fontWeight: '700', marginTop: 2 },
  headerActions: { flexDirection: 'row', gap: 8, marginLeft: 8 },
  headerButton: { paddingVertical: 8, paddingHorizontal: 10 },
  headerButtonText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  backButton: { minWidth: 100, paddingVertical: 8 },
  mapHeaderTitle: { color: '#fff', fontSize: 18, fontWeight: '700' },
  headerSpacer: { width: 100 },
  listContent: { padding: 16, paddingBottom: 36 },
  summary: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  summaryText: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  queueBadge: { backgroundColor: '#e5ebf5', color: colors.primaryDark, fontSize: 12, fontWeight: '700', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 16 },
  deliveryCard: { backgroundColor: colors.surface, borderRadius: 14, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: colors.border },
  cardHeading: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, marginBottom: 12 },
  cardTitleWrap: { flex: 1 },
  trackingNumber: { color: colors.ink, fontWeight: '800', fontSize: 16 },
  recipient: { color: colors.muted, marginTop: 3, fontSize: 14 },
  statusBadge: { color: colors.primaryDark, backgroundColor: '#e8eef9', overflow: 'hidden', borderRadius: 12, paddingHorizontal: 9, paddingVertical: 5, fontSize: 11, fontWeight: '700' },
  detail: { color: colors.ink, fontSize: 13, lineHeight: 19, marginBottom: 3 },
  detailLabel: { fontWeight: '700', color: '#526174' },
  cardActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  actionButton: { minHeight: 40, justifyContent: 'center', alignItems: 'center', borderRadius: 9, paddingHorizontal: 13, paddingVertical: 9 },
  primaryButton: { backgroundColor: colors.primary },
  secondaryButton: { borderWidth: 1, borderColor: colors.border, backgroundColor: '#fff' },
  disabledButton: { opacity: 0.48 },
  actionButtonText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  secondaryButtonText: { color: colors.primaryDark },
  messageBox: { backgroundColor: '#fff1ed', borderColor: '#f2c4b8', borderWidth: 1, borderRadius: 9, padding: 11, marginBottom: 12 },
  messageText: { color: colors.danger, fontSize: 13, lineHeight: 18 },
  emptyState: { backgroundColor: colors.surface, borderRadius: 14, padding: 22, alignItems: 'center', borderWidth: 1, borderColor: colors.border, marginTop: 8 },
  emptyTitle: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  emptyText: { color: colors.muted, textAlign: 'center', marginTop: 6, lineHeight: 20 },
  busyIndicator: { marginVertical: 16 },
  signInArea: { flex: 1, justifyContent: 'center', padding: 20 },
  signInCard: { backgroundColor: colors.surface, borderRadius: 16, padding: 20, borderWidth: 1, borderColor: colors.border },
  signInTitle: { color: colors.ink, fontSize: 22, fontWeight: '800' },
  signInIntro: { color: colors.muted, marginTop: 6, marginBottom: 18, lineHeight: 20 },
  roleChoices: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  roleChoice: { flex: 1, minHeight: 38, justifyContent: 'center', alignItems: 'center', borderRadius: 9, borderWidth: 1, borderColor: colors.border, backgroundColor: '#fff' },
  selectedRoleChoice: { borderColor: colors.primary, backgroundColor: '#e8eef9' },
  roleChoiceText: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  selectedRoleChoiceText: { color: colors.primaryDark },
  staffMetrics: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  staffMetric: { flex: 1, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  staffMetricValue: { color: colors.ink, fontSize: 22, fontWeight: '800' },
  staffMetricLabel: { color: colors.muted, fontSize: 12, marginTop: 3 },
  filterChoices: { flexDirection: 'row', gap: 7, marginBottom: 12 },
  filterButton: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 38, borderRadius: 9, borderWidth: 1, borderColor: colors.border, backgroundColor: '#fff' },
  selectedFilterButton: { borderColor: colors.primary, backgroundColor: '#e8eef9' },
  filterButtonText: { color: colors.muted, fontSize: 11, fontWeight: '700' },
  selectedFilterButtonText: { color: colors.primaryDark },
  courierChoices: { flexGrow: 0, marginBottom: 5 },
  courierChoice: { marginRight: 7, marginVertical: 2, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: '#fff' },
  selectedCourierChoice: { borderColor: colors.primary, backgroundColor: '#e8eef9' },
  courierChoiceText: { color: colors.muted, fontSize: 11, fontWeight: '700' },
  selectedCourierChoiceText: { color: colors.primaryDark },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border, borderRadius: 9, minHeight: 48, paddingHorizontal: 12, color: colors.ink, marginBottom: 10 },
  map: { flex: 1 },
  attribution: { position: 'absolute', right: 7, bottom: 8, backgroundColor: '#ffffffdd', color: '#303030', fontSize: 10, paddingHorizontal: 5, paddingVertical: 3 },
  proofContent: { padding: 20, paddingTop: Platform.OS === 'ios' ? 28 : 20, paddingBottom: 36 },
  proofHeading: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 14, gap: 8 },
  proofTitle: { color: colors.ink, fontSize: 22, fontWeight: '800', marginBottom: 4 },
  bodyText: { color: colors.muted, lineHeight: 20, marginBottom: 12 },
  closeButton: { paddingHorizontal: 8, paddingVertical: 5 },
  closeButtonText: { color: colors.primary, fontWeight: '700' },
  signaturePad: { height: 150, borderWidth: 1, borderColor: '#aeb9c8', borderRadius: 8, backgroundColor: '#fff', overflow: 'hidden', justifyContent: 'center', alignItems: 'center' },
  signatureHint: { position: 'absolute', color: '#a0a9b5', pointerEvents: 'none' },
  clearButton: { alignSelf: 'flex-start', paddingVertical: 8, marginBottom: 7 },
  clearButtonText: { color: colors.primary, fontWeight: '700' },
  fieldLabel: { color: colors.ink, fontWeight: '700', fontSize: 13, marginBottom: 6 },
  barcodeRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  barcodeInput: { flex: 1 },
  scannerPage: { flex: 1, justifyContent: 'center', padding: 20, gap: 16 },
  camera: { height: 420, width: '100%', overflow: 'hidden', borderRadius: 12 },
});
