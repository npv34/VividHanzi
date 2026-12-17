# Study tab: review first

**Why.** The tab is called "Ôn tập" (review) but had nothing to review: a learner with due words saw "No sets yet". It was about HSK and topic sets, while the centre's learners study courses. Free writing practice and sessions of one exercise type existed without any link, and the fifth inner tab did not fit a phone.

**What was approved.** One page, no inner tabs, top to bottom:

1. *Today*: due words, questions missed before, what to focus on, and one button to the quick review. Nothing due: it says so and offers more. Nothing learned yet: it leads to Courses.
2. *Practise one thing* (once something is learned): writing, difficult words (with their count), tones, flashcards; and the characters written wrong, when there are any.
3. *Sets you study*, if any, with their progress; each opens the set.
4. *Learn more*: HSK levels, topics, my sets, readings.

Home keeps its review button. Sessions, grading, progress and every URL stay the same.

**Approaches**

1. One page (chosen): the daily task is on top, self-study stays below.
2. A Today card over the five tabs: less work, but still crowded and cut off.
3. Only words from courses, without HSK and topics: the cleanest, but nowhere to learn more.

**Calls made while building.** `useReviewToday` gives Home and this page the same missed questions and focus. The due count is every learned word that is due, as the review picks from, not only HSK. Learn, Study and Remove are on the set's own page.
