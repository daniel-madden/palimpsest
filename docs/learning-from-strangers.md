# Learning from strangers

*An update from PALIMPSEST, a browser experiment in how conventions survive population replacement.*

What happens if you give a new generation the wrong history?

Imagine finding a notebook full of successful conversations. Every entry tells you what someone saw, which symbol they sent and what their partner guessed. The examples are accurate. There’s just one catch. The notebook came from a different community.

In PALIMPSEST, that notebook turned out to be an excellent teaching aid. It was a poor guide to what the previous generation meant.

## The result hidden by a perfect score

The game is small. A sender sees one of four targets. A receiver sees one symbol and tries to guess the target. Both earn a point for a correct answer. After 800 rounds, everyone is replaced.

I wanted to know how much it mattered *whose* examples the newcomers studied. So I compared populations that received their predecessors’ records with populations that received records from strangers. The strangers had learned the same task independently. Both sets of newcomers got 200 updates from records before live practice began.

Across 20 paired seeds, the two groups were almost indistinguishable early in practice. They got **82.6% and 82.3%** of their guesses right. By the final test, both scored **100%**.

Then I switched their partners.

![Six-condition comparison from Custom Laboratory showing early accuracy, final accuracy and cross-generation compatibility](images/paired-study.png)

With learning paused, I tested new senders with previous receivers and previous senders with new receivers. The populations that studied their own history scored **100%**. Those that studied strangers scored **21.7%**, close to the 25% expected from guessing.

A symbol can be useful to everyone in a group and still mean something completely different next door. The final score alone would have hidden that distinction.

## Where the result breaks down

When I increased the population from two senders and two receivers to twelve of each, the same 800 rounds had to stretch across many more partners. Even with their own records, these populations scored just 38.8% internally and 29.9% across generations. At 10,000 rounds, both scores reached 100%.

That leaves an important question. How much practice does a population need to settle on a convention stable enough to pass on? The next experiment I’d run would sample the space between those two budgets. I’d also give a group without records extra live practice to see how much of the early advantage comes from the additional updates alone.

This is a deliberately narrow model. The agents already have a channel, a shared goal and a fixed set of symbols. The experiment asks how one particular code survives when its users disappear.

[Try the comparison step by step](walkthrough.md#try-an-unrelated-archive) · [Review the tests and limitations](verification/scenario-sweep.md) · [Explore PALIMPSEST](../README.md)

---

[Project policy](../.github/CONTRIBUTING.md) · Forks are welcome. The main repository is closed to outside contributions.
