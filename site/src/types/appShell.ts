import type { UseCompareResult } from '../hooks/useCompare';
import type { UseListingsResult } from '../hooks/useListings';

export type AppOutletContext = UseListingsResult & { compare: UseCompareResult };
