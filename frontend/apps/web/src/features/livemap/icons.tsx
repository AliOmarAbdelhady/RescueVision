import { Ambulance, Anchor, Building2, Car, Construction, Drone, Factory, Flag, Flame, Fuel, HeartPulse, Hospital, House, Landmark, MapPin,
  OctagonX, Route, Search, Shield, Siren, SquareDashed, Tent, TriangleAlert, Truck, UserRound, Waves, Wind, Zap, type LucideIcon } from "lucide-react";
import type { LayerName, Place } from "./model";

export const layerIcons: Record<LayerName, LucideIcon> = {
  case: UserRound, sos: Siren, unit: Ambulance, mission: Flag, route: Route, facility: Hospital, hazard: Flame,
  alert: TriangleAlert, asset: Zap, road: OctagonX, building: Building2, zone: SquareDashed,
};
const kinds: Partial<Record<string, LucideIcon>> = {
  FLOOD_WATER: Waves, FIRE: Flame, SMOKE: Wind, GAS_LEAK: Wind, DOWNED_POWER_LINE: Zap, COLLAPSE_RISK: Building2, DEBRIS: Construction,
  CHEMICAL_SPILL: Factory, HOSPITAL: Hospital, FIELD_HOSPITAL: HeartPulse, SHELTER: Tent, FIRE_STATION: Truck, POLICE_STATION: Shield,
  POWER_LINE: Zap, TRANSFORMER: Zap, SUBSTATION: Zap, GAS_PIPELINE: Factory, FUEL_STATION: Fuel, SEARCH_RESCUE: Search, MEDICAL_EVACUATION: HeartPulse,
  FIRE_SUPPRESSION: Flame, ROAD_SECURITY: Shield, DAMAGE_SURVEY: Building2, DRONE_SURVEY: Drone, EVACUATION: House,
};
const services: Partial<Record<string, LucideIcon>> = { EMS: Ambulance, FIRE: Truck, POLICE: Car, GOVERNMENT: Landmark, BOAT: Anchor };

export function iconFor(layer: Place["layer"], kind?: string | null): LucideIcon {
  if (layer === "point") return MapPin;
  if (layer === "unit") return services[kind ?? ""] ?? layerIcons.unit;
  return kinds[kind ?? ""] ?? layerIcons[layer];
}
