import { useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import { useToast } from '@/components/ui/Toast';
import { db } from '@/data/db';
import { ProfileError, saveAvatar } from '@/data/repositories/profile';
import type { Profile } from '@/domain/models/schemas';
import { AvatarError, avatarFromFile } from '@/lib/avatar';
import { ProfileAvatar } from './ProfileAvatar';

/**
 * The profile photo: tap it to choose one from the phone (or take one), and remove it again.
 * It is shrunk to a 256 px square on the phone before it is saved, and syncs with the profile.
 */
export function PhotoPicker({ profile, editable }: { profile: Profile; editable: boolean }) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function choose(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      await saveAvatar(db, await avatarFromFile(file));
      toast('Photo saved');
    } catch (e) {
      toast(
        e instanceof AvatarError || e instanceof ProfileError
          ? e.message
          : 'Could not use that photo. Try another one.',
      );
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await saveAvatar(db, null);
      toast('Photo removed');
    } finally {
      setBusy(false);
    }
  }

  if (!editable)
    return <ProfileAvatar name={profile.displayName} avatar={profile.avatar} size={80} />;
  return (
    <div className="flex flex-col items-center gap-2" data-photo-picker>
      <button
        type="button"
        className="pressable relative rounded-full"
        onClick={() => input.current?.click()}
        disabled={busy}
        aria-label={profile.avatar ? 'Change profile photo' : 'Add a profile photo'}
        data-choose-photo
      >
        <ProfileAvatar name={profile.displayName} avatar={profile.avatar} size={80} />
        <span className="absolute -bottom-0.5 -right-0.5 flex size-7 items-center justify-center rounded-full border-2 border-surface bg-lime text-black">
          <Camera className="size-3.5" aria-hidden />
        </span>
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => void choose(e.target.files?.[0])}
        data-photo-input
      />
      {profile.avatar ? (
        <button
          type="button"
          className="type-meta text-text-2 underline-offset-2 hover:underline"
          onClick={() => void remove()}
          disabled={busy}
          data-remove-photo
        >
          Remove photo
        </button>
      ) : null}
    </div>
  );
}
