import type { CreditVideo } from '@/lib/credit-video';

export function CreditVideoLinks({ videos }: { videos?: CreditVideo[] }) {
  if (!videos?.length) return null;
  return (
    <div className="mt-1 flex max-w-sm flex-col gap-1 text-xs whitespace-normal">
      {videos.map((video) => (
        <a
          key={video.videoId}
          href={`https://www.youtube.com/watch?v=${encodeURIComponent(video.videoId)}`}
          target="_blank"
          rel="noopener noreferrer"
          title={video.videoTitle}
          className="text-muted-foreground hover:text-foreground break-words hover:underline"
        >
          {video.videoTitle}
        </a>
      ))}
    </div>
  );
}
