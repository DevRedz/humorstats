-- HumorLens: per-study summary view (read-only, one-time setup).
--
-- Why: the study list needs vote/view/participant totals for every study. Without this view
-- the app would have to download all ~367k vote events through the API (hundreds of requests)
-- on every page load. With it, the list costs one request.
--
-- Safe to run more than once. It creates no tables, changes no data, and uses
-- security_invoker, so it applies the signed-in user's own permissions to the underlying tables.
--
-- Run it once in your Supabase project: Dashboard -> SQL Editor -> paste -> Run.

create or replace view public.humorlens_study_summary
with (security_invoker = true) as
with vote_groups as (
  -- One row per study x participant x vote value: shrinks ~367k events to a few thousand rows.
  select m.study_id, e.profile_id, e.vote_value::text as vote_value, count(*) as n
  from public.study_caption_vote_events e
  join public.study_caption_mappings m on m.id = e.study_caption_mapping_id
  group by 1, 2, 3
),
vote_totals as (
  select study_id,
         sum(n) as votes,
         coalesce(sum(n) filter (where vote_value in ('funny', 'very funny')), 0) as positive_votes,
         coalesce(sum(n) filter (where vote_value = 'didnt get it'), 0) as didnt_get_it_votes,
         array_agg(distinct vote_value order by vote_value) as vote_values
  from vote_groups
  group by study_id
),
session_likes as (
  -- Positive votes that can be matched to a caption view in the same session.
  select distinct profile_id, study_caption_mapping_id, session_id
  from public.study_caption_vote_events
  where session_id is not null and vote_value::text in ('funny', 'very funny')
),
views as (
  select distinct m.study_id, e.profile_id, e.study_caption_mapping_id, e.session_id
  from public.study_caption_navigation_events e
  join public.study_caption_mappings m on m.id = e.study_caption_mapping_id
  where e.session_id is not null
),
view_totals as (
  select v.study_id, count(*) as views, count(l.profile_id) as likes
  from views v
  left join session_likes l
    on l.profile_id = v.profile_id
   and l.study_caption_mapping_id = v.study_caption_mapping_id
   and l.session_id = v.session_id
  group by v.study_id
),
participants as (
  select study_id, profile_id from vote_groups
  union
  select study_id, profile_id from views
),
participant_totals as (
  select p.study_id,
         count(*) as participants,
         count(*) filter (where exists (
           select 1 from public.demographic_user_responses r where r.user_id = p.profile_id
         )) as with_demographics
  from participants p
  group by p.study_id
),
caption_totals as (
  select study_id, count(*) as captions from public.study_caption_mappings group by study_id
)
select s.id as study_id,
       coalesce(c.captions, 0) as captions,
       coalesce(vt.votes, 0) as votes,
       coalesce(vt.positive_votes, 0) as positive_votes,
       coalesce(vt.didnt_get_it_votes, 0) as didnt_get_it_votes,
       coalesce(vt.vote_values, '{}') as vote_values,
       coalesce(w.views, 0) as views,
       coalesce(w.likes, 0) as likes,
       coalesce(p.participants, 0) as participants,
       coalesce(p.with_demographics, 0) as with_demographics
from public.studies s
left join caption_totals c on c.study_id = s.id
left join vote_totals vt on vt.study_id = s.id
left join view_totals w on w.study_id = s.id
left join participant_totals p on p.study_id = s.id;

grant select on public.humorlens_study_summary to authenticated;

-- Ask the Supabase API to pick up the new view straight away.
notify pgrst, 'reload schema';
