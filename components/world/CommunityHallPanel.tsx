import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createCommunityCommentAction,
  createCommunityPostAction,
  joinCommunitySpaceAction,
} from "@/app/castle/community/actions";

const notices: Record<string, string> = {
  joined: "You have entered the community space.",
  "membership-exists": "Your membership already exists or requires review.",
  posted: "Your message has been placed in the hall.",
  commented: "Your reply has been recorded.",
};

const errors: Record<string, string> = {
  "invalid-space": "That community space could not be identified.",
  "join-failed": "The community could not accept your membership. Check its access policy.",
  "invalid-post": "Posts must contain between 1 and 10,000 characters.",
  "post-failed": "Your message could not be published. Join the space first.",
  "invalid-comment": "Replies must contain between 1 and 5,000 characters.",
  "comment-failed": "Your reply could not be published. Confirm your membership.",
};

export async function CommunityHallPanel({
  supabase,
  memberId,
  locationId,
  message,
  error,
}: {
  supabase: SupabaseClient;
  memberId: string;
  locationId: string;
  message?: string;
  error?: string;
}) {
  const { data: spaces, error: spacesError } = await supabase
    .from("community_spaces")
    .select("id, slug, display_name, description, visibility_state")
    .eq("location_id", locationId)
    .eq("status", "ACTIVE")
    .order("display_name", { ascending: true });

  const spaceIds = (spaces ?? []).map((space) => space.id);
  const [{ data: memberships }, { data: posts, error: postsError }] = await Promise.all([
    supabase
      .from("community_memberships")
      .select("space_id, status, member_role")
      .eq("member_id", memberId)
      .in("space_id", spaceIds.length ? spaceIds : ["00000000-0000-0000-0000-000000000000"]),
    spaceIds.length
      ? supabase
          .from("community_posts")
          .select("id, space_id, author_id, body, created_at")
          .in("space_id", spaceIds)
          .eq("status", "PUBLISHED")
          .order("created_at", { ascending: false })
          .limit(40)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const postIds = (posts ?? []).map((post) => post.id);
  const [{ data: comments }, { data: authors }] = await Promise.all([
    postIds.length
      ? supabase
          .from("community_comments")
          .select("id, post_id, author_id, body, created_at")
          .in("post_id", postIds)
          .eq("status", "PUBLISHED")
          .order("created_at", { ascending: true })
      : Promise.resolve({ data: [], error: null }),
    supabase
      .from("profiles")
      .select("id, display_name")
      .in(
        "id",
        [...new Set([
          ...(posts ?? []).map((post) => post.author_id),
          ...(comments ?? []).map((comment) => comment.author_id),
        ])].length
          ? [...new Set([
              ...(posts ?? []).map((post) => post.author_id),
              ...(comments ?? []).map((comment) => comment.author_id),
            ])]
          : [memberId],
      ),
  ]);

  const membershipBySpace = new Map((memberships ?? []).map((item) => [item.space_id, item]));
  const spaceById = new Map((spaces ?? []).map((space) => [space.id, space]));
  const authorById = new Map((authors ?? []).map((author) => [author.id, author.display_name]));
  const commentsByPost = new Map<string, NonNullable<typeof comments>>();
  for (const comment of comments ?? []) {
    const current = commentsByPost.get(comment.post_id) ?? [];
    current.push(comment);
    commentsByPost.set(comment.post_id, current);
  }

  return (
    <section className="community-panel" aria-labelledby="community-title">
      <div className="castle-section-heading">
        <div>
          <p className="eyebrow">FIRST FLOOR · ENVOY AND COMMUNITY</p>
          <h2 id="community-title">The Community Hall</h2>
        </div>
        <span className="directory-count">{spaces?.length ?? 0} ACTIVE SPACES</span>
      </div>

      {message && notices[message] ? <p className="auth-message" role="status">{notices[message]}</p> : null}
      {error && errors[error] ? <p className="auth-error" role="alert">{errors[error]}</p> : null}

      {spacesError ? (
        <p className="auth-error" role="alert">Community spaces could not be loaded. Confirm the database installation and access policies.</p>
      ) : spaces && spaces.length > 0 ? (
        <div className="community-space-list">
          {spaces.map((space) => {
            const membership = membershipBySpace.get(space.id);
            const joined = membership?.status === "ACTIVE";
            const spacePosts = (posts ?? []).filter((post) => post.space_id === space.id);
            return (
              <article className="community-space" key={space.id}>
                <div className="community-space-heading">
                  <div>
                    <span className="community-space-kicker">COMMUNITY SPACE · {space.visibility_state}</span>
                    <h3>{space.display_name}</h3>
                    {space.description ? <p>{space.description}</p> : null}
                  </div>
                  {joined ? (
                    <span className="community-member-status">MEMBER · {membership.member_role}</span>
                  ) : membership ? (
                    <span className="community-member-status">{membership.status}</span>
                  ) : (
                    <form action={joinCommunitySpaceAction}>
                      <input type="hidden" name="spaceId" value={space.id} />
                      <button className="community-join-button" type="submit">Enter Space</button>
                    </form>
                  )}
                </div>

                {joined ? (
                  <form action={createCommunityPostAction} className="community-compose">
                    <input type="hidden" name="spaceId" value={space.id} />
                    <label>
                      <span>Leave a message in {space.display_name}</span>
                      <textarea name="body" rows={3} maxLength={10000} required placeholder="Write a considered message for the residents…" />
                    </label>
                    <button type="submit" className="community-join-button">Publish Message</button>
                  </form>
                ) : null}

                <div className="community-post-list">
                  {spacePosts.length ? spacePosts.map((post) => (
                    <article className="community-post" key={post.id}>
                      <div className="community-post-meta">
                        <strong>{authorById.get(post.author_id) ?? "Castle Resident"}</strong>
                        <time dateTime={post.created_at}>{new Date(post.created_at).toLocaleString()}</time>
                      </div>
                      <p>{post.body}</p>
                      <div className="community-comment-list">
                        {(commentsByPost.get(post.id) ?? []).map((comment) => (
                          <div className="community-comment" key={comment.id}>
                            <strong>{authorById.get(comment.author_id) ?? "Resident"}</strong>
                            <p>{comment.body}</p>
                          </div>
                        ))}
                      </div>
                      {joined ? (
                        <form action={createCommunityCommentAction} className="community-reply">
                          <input type="hidden" name="postId" value={post.id} />
                          <label>
                            <span>Reply</span>
                            <input name="body" type="text" maxLength={5000} required placeholder="Add a reply…" />
                          </label>
                          <button type="submit" aria-label="Publish reply">↗</button>
                        </form>
                      ) : null}
                    </article>
                  )) : (
                    <p className="community-empty">No messages have been placed here yet.</p>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="community-empty-state">
          <h3>The hall is quiet.</h3>
          <p>No community spaces have been established in this chamber yet.</p>
        </div>
      )}
      {postsError ? <p className="auth-error" role="alert">Some community messages could not be loaded.</p> : null}
    </section>
  );
}
