import { createContext, useContext, useEffect, useState } from "react";

import { googleMapServices, type MapServices } from "~/lib/google-maps";
import { type What3wordsClient, what3wordsApiClient } from "~/lib/what3words";

export type MapPickerServices = {
  what3words: What3wordsClient;
  maps: MapServices;
};

export const mapPickerServices: MapPickerServices = {
  what3words: what3wordsApiClient,
  maps: googleMapServices,
};

export const MapPickerContext = createContext<MapPickerServices | null>(null);

export function useMapPicker(): MapPickerServices | null {
  const services = useContext(MapPickerContext);
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    if (!services) {
      setEnabled(false);
      return;
    }

    let cancelled = false;
    void services.what3words
      .status()
      .then((status) => {
        if (!cancelled) {
          setEnabled(status.enabled);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setEnabled(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [services]);

  return enabled && services ? services : null;
}
