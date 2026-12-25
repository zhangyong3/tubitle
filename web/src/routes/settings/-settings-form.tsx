import { useEffect, useState } from 'react';
import { useForm } from '@tanstack/react-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';

import { apiPatch } from '@/lib/api-client';
import {
  formatLanguageName,
  openExtensionLanguageSettings,
  readExtensionLanguageSettings,
  subscribeExtensionLanguageSettings,
} from '@/lib/extension-language-settings';
import { m } from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { ChromeInstallButton } from '@/components/chrome-install-button';
import { TextField } from '@/components/form-field';
import { ImageUploader, ImageUploaderValue } from '@/components/image-uploader';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const profileSchema = z.object({
  name: z.string().min(1),
});

export function SettingsForm({
  name: initialName,
  email,
  image: initialImage,
}: {
  name: string;
  email: string;
  image: string;
}) {
  const [image, setImage] = useState(initialImage);
  const [openingExtension, setOpeningExtension] = useState(false);
  const queryClient = useQueryClient();
  const locale = getLocale();

  const { data: languageSettings, isLoading: languageLoading } = useQuery({
    queryKey: ['tubitle-extension-language-settings'],
    queryFn: readExtensionLanguageSettings,
    refetchOnWindowFocus: 'always',
  });

  useEffect(() => {
    return subscribeExtensionLanguageSettings((next) => {
      queryClient.setQueryData(['tubitle-extension-language-settings'], next);
    });
  }, [queryClient]);

  const proficiencyLabels = {
    A: m['settings.profile.level_a'](),
    B: m['settings.profile.level_b'](),
    C: m['settings.profile.level_c'](),
  } as const;

  async function handleOpenExtensionSettings() {
    setOpeningExtension(true);
    try {
      const opened = await openExtensionLanguageSettings();
      if (!opened) {
        toast.error(m['settings.profile.extension_open_failed']());
      }
    } finally {
      setOpeningExtension(false);
    }
  }

  const saveMutation = useMutation({
    mutationFn: (values: { name: string; image: string }) =>
      apiPatch('/api/user/profile', values),
    onSuccess: () => {
      toast.success(m['settings.profile.saved']());
      queryClient.invalidateQueries({ queryKey: ['user-info'] });
    },
    onError: (err: any) => {
      toast.error(getLocale() === 'ja' ? m['settings.profile.save_failed']() : err?.message || m['settings.profile.save_failed']());
    },
  });

  const form = useForm({
    defaultValues: { name: initialName },
    validators: { onSubmit: profileSchema },
    onSubmit: async ({ value }) => {
      await saveMutation
        .mutateAsync({ name: value.name, image })
        .catch(() => {});
    },
  });

  function handleAvatarChange(items: ImageUploaderValue[]) {
    const uploaded = items.find(
      (item) => item.status === 'uploaded' && item.url
    );
    setImage(uploaded?.url || '');
  }

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <div>
        <h1 className="text-2xl font-bold">{m['settings.profile.title']()}</h1>
        <p className="text-muted-foreground">
          {m['settings.profile.description']()}
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          form.handleSubmit();
        }}
      >
        <Card>
          <CardHeader>
            <CardTitle>{m['settings.profile.profile']()}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6 pb-2">
            <div className="space-y-2">
              <Label>{m['settings.profile.avatar']()}</Label>
              <ImageUploader
                defaultPreviews={image ? [image] : []}
                onChange={handleAvatarChange}
                maxSizeMB={2}
                emptyHint={m['settings.profile.avatar_hint']()}
              />
            </div>
            <div className="space-y-2">
              <form.Field name="name">
                {(field) => (
                  <TextField
                    field={field}
                    label={m['settings.profile.name']()}
                    required
                  />
                )}
              </form.Field>
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">{m['settings.profile.email']()}</Label>
              <Input id="email" value={email} disabled className="opacity-60" />
            </div>
          </CardContent>
          <CardFooter>
            <form.Subscribe selector={(s) => s.isSubmitting}>
              {(isSubmitting) => (
                <Button
                  type="submit"
                  disabled={isSubmitting || saveMutation.isPending}
                >
                  {isSubmitting || saveMutation.isPending
                    ? m['settings.profile.saving']()
                    : m['settings.profile.save']()}
                </Button>
              )}
            </form.Subscribe>
          </CardFooter>
        </Card>
      </form>

      <Card>
        <CardHeader>
          <CardTitle>{m['settings.profile.learning_title']()}</CardTitle>
          <CardDescription>
            {m['settings.profile.learning_description']()}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {languageLoading ? (
            <p className="text-muted-foreground text-sm">
              {m['settings.profile.loading']()}
            </p>
          ) : languageSettings ? (
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="native-language">
                  {m['settings.profile.native_language']()}
                </Label>
                <Input
                  id="native-language"
                  value={formatLanguageName(
                    languageSettings.targetLanguage,
                    locale
                  )}
                  readOnly
                  disabled
                  className="opacity-80"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="learning-language">
                  {m['settings.profile.learning_language']()}
                </Label>
                <Input
                  id="learning-language"
                  value={formatLanguageName(
                    languageSettings.learningLanguage,
                    locale
                  )}
                  readOnly
                  disabled
                  className="opacity-80"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="proficiency-level">
                  {m['settings.profile.proficiency_level']()}
                </Label>
                <Input
                  id="proficiency-level"
                  value={proficiencyLabels[languageSettings.proficiencyLevel]}
                  readOnly
                  disabled
                  className="opacity-80"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-muted-foreground text-sm">
                {m['settings.profile.extension_not_detected']()}
              </p>
              <ChromeInstallButton
                utm={{ source: 'website', medium: 'settings_profile' }}
              />
            </div>
          )}
        </CardContent>
        {languageSettings ? (
          <CardFooter>
            <Button
              type="button"
              variant="outline"
              disabled={openingExtension}
              onClick={() => void handleOpenExtensionSettings()}
            >
              {openingExtension
                ? m['settings.profile.opening_extension']()
                : m['settings.profile.edit_in_extension']()}
              <ExternalLink className="ml-2 h-4 w-4" />
            </Button>
          </CardFooter>
        ) : null}
      </Card>
    </div>
  );
}
