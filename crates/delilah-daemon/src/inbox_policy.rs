//! One table for what each inbox kind means: whether it counts as "needs you", whether
//! it is blocking (not clearable by hand) and how long a notice lives. Shared with the
//! client through the fixtures `blocking_kinds.json` and `needs_you_kinds.json`.

use std::time::Duration;

use crate::inbox::ItemKind;

const HOUR: u64 = 3600;
const DAY: u64 = 24 * HOUR;

/// Every kind, in urgency order.
#[cfg(test)]
pub(crate) const ALL: [ItemKind; 20] = [
    ItemKind::Permission,
    ItemKind::Question,
    ItemKind::Error,
    ItemKind::PrFailed,
    ItemKind::PrReview,
    ItemKind::PrAutofix,
    ItemKind::Branch,
    ItemKind::Waiting,
    ItemKind::Review,
    ItemKind::Handoff,
    ItemKind::Autopilot,
    ItemKind::SuggestReview,
    ItemKind::PrBlocked,
    ItemKind::BaseStale,
    ItemKind::ParentTaskLive,
    ItemKind::ParentTaskReady,
    ItemKind::Paused,
    ItemKind::Failed,
    ItemKind::TurnDone,
    ItemKind::PrOpened,
];

/// Blocking items wait on the user for the agent to go on: never removed by hand.
pub(crate) fn blocking(kind: ItemKind) -> bool {
    matches!(
        kind,
        ItemKind::Permission
            | ItemKind::Question
            | ItemKind::Error
            | ItemKind::Waiting
            | ItemKind::PrFailed
            | ItemKind::PrReview
            | ItemKind::PrAutofix
            | ItemKind::PrBlocked
    )
}

/// Counted as "needs you" and never expires: the blocking kinds plus the ones that stop
/// or await the person without blocking an agent.
pub(crate) fn needs_you(kind: ItemKind) -> bool {
    blocking(kind)
        || matches!(
            kind,
            ItemKind::Failed
                | ItemKind::Branch
                | ItemKind::BaseStale
                | ItemKind::SuggestReview
                | ItemKind::Handoff
        )
}

/// Not read by `collect()` yet (WP-03 applies it).
#[allow(dead_code)]
/// How long a notice stays live after it was raised; `None` for kinds that need you.
pub(crate) fn life(kind: ItemKind) -> Option<Duration> {
    if needs_you(kind) {
        return None;
    }
    let secs = match kind {
        ItemKind::Paused => DAY,
        ItemKind::PrOpened | ItemKind::TurnDone => 2 * DAY,
        _ => 7 * DAY,
    };
    Some(Duration::from_secs(secs))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn names(pred: impl Fn(ItemKind) -> bool) -> Vec<String> {
        let mut v: Vec<String> = ALL
            .iter()
            .filter(|k| pred(**k))
            .map(|k| k.name().to_string())
            .collect();
        v.sort();
        v
    }

    fn fixture(raw: &str) -> Vec<String> {
        let mut v: Vec<String> = serde_json::from_str(raw).unwrap();
        v.sort();
        v
    }

    #[test]
    fn needs_you_kinds_match_the_shared_fixture() {
        let raw = include_str!("../tests/fixtures/needs_you_kinds.json");
        assert_eq!(names(needs_you), fixture(raw));
    }

    #[test]
    fn blocking_kinds_still_match_their_fixture() {
        let raw = include_str!("../tests/fixtures/blocking_kinds.json");
        assert_eq!(names(blocking), fixture(raw));
    }

    #[test]
    fn every_blocking_kind_needs_you() {
        assert!(ALL.iter().all(|k| !blocking(*k) || needs_you(*k)));
    }

    #[test]
    fn life_is_none_exactly_for_needs_you_kinds() {
        for k in ALL {
            assert_eq!(life(k).is_none(), needs_you(k), "{}", k.name());
        }
    }

    #[test]
    fn lives_follow_the_policy() {
        let h = |n: u64| Some(Duration::from_secs(n * 3600));
        assert_eq!(life(ItemKind::Paused), h(24));
        assert_eq!(life(ItemKind::PrOpened), h(48));
        assert_eq!(life(ItemKind::TurnDone), h(48));
        assert_eq!(life(ItemKind::ParentTaskReady), h(168));
        assert_eq!(life(ItemKind::ParentTaskLive), h(168));
        assert_eq!(life(ItemKind::Failed), None);
    }

    #[test]
    fn all_lists_every_kind_once() {
        let mut n = names(|_| true);
        n.dedup();
        assert_eq!(n.len(), 20);
    }
}
