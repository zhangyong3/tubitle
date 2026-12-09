import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';

import {
  browseResources,
  findPublicChannel,
} from '@/modules/resources/service';
import { resourceSearch } from '@/lib/resources';

export const browseResourcesFn = createServerFn({ method: 'GET' })
  .validator(
    z.object({
      page: z.enum(['home', 'channels', 'videos']),
      search: z.record(z.string(), z.unknown()),
    })
  )
  .handler(({ data }) =>
    browseResources(resourceSearch(data.search), data.page)
  );

export const findResourceChannelFn = createServerFn({ method: 'GET' })
  .validator(z.string().max(100))
  .handler(({ data }) => findPublicChannel(data));
