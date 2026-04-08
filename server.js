

import dotenv from 'dotenv';
dotenv.config();

import express from 'express';
import cors from 'cors';
import fetch from 'node-fetch';
import fs from 'fs';

const app = express();
const PORT = process.env.PORT || 3333;

// Configuração de CORS
app.use(cors({ origin: '*' }));
app.use(express.json());

// ============================================
// 🔥 PROFESSIONAL PATTERN MATCHING ENGINE
// ============================================

class PatternMatcher {
    constructor(patterns) {
        this.patterns = patterns;
        this.cache = new Map();
        this.stats = { hits: 0, misses: 0, cacheHits: 0 };
        this.indexedPatterns = this.buildIndex();
    }

    // Normalização multi-nível
    normalize(expr, level = 'full') {
        let normalized = expr.toLowerCase().trim();
        
        if (level === 'basic' || level === 'full') {
            normalized = normalized
                .replace(/\s+/g, '')
                .replace(/\\?lim/g, 'lim')
                .replace(/\\?int/g, 'int')
                .replace(/\\?frac/g, 'frac')
                .replace(/\\?sqrt/g, 'sqrt');
        }
        
        if (level === 'full') {
            normalized = normalized
                .replace(/sinh?/g, (m) => m === 'sinh' ? 'sinh' : 'sin')
                .replace(/cosh?/g, (m) => m === 'cosh' ? 'cosh' : 'cos')
                .replace(/tanh?/g, (m) => m === 'tanh' ? 'tanh' : 'tan')
                .replace(/arcsin|asin/g, 'arcsin')
                .replace(/arccos|acos/g, 'arccos')
                .replace(/arctan|atan/g, 'arctan')
                .replace(/exp|e\^{?x}?/g, 'e^x')
                .replace(/ln|log|log10/g, 'ln')
                .replace(/∫|\\int/g, '∫')
                .replace(/∂|\\partial/g, '∂')
                .replace(/∞|\\infty/g, '∞')
                .replace(/(\d+)\^(\d+)/g, '$1^$2')
                .replace(/x\*\*(\d+)/g, 'x^$1');
        }
        
        return normalized;
    }

    // Build index for fast lookup
    buildIndex() {
        const index = new Map();
        for (const pattern of this.patterns) {
            for (const token of pattern.match) {
                const normalizedToken = this.normalize(token, 'full');
                if (!index.has(normalizedToken)) {
                    index.set(normalizedToken, []);
                }
                index.get(normalizedToken).push(pattern);
            }
        }
        return index;
    }

    // Levenshtein distance for fuzzy matching
    levenshteinDistance(str1, str2) {
        const track = Array(str2.length + 1).fill(null).map(() =>
            Array(str1.length + 1).fill(null));
        
        for (let i = 0; i <= str1.length; i++) track[0][i] = i;
        for (let j = 0; j <= str2.length; j++) track[j][0] = j;
        
        for (let j = 1; j <= str2.length; j++) {
            for (let i = 1; i <= str1.length; i++) {
                const indicator = str1[i - 1] === str2[j - 1] ? 0 : 1;
                track[j][i] = Math.min(
                    track[j][i - 1] + 1,
                    track[j - 1][i] + 1,
                    track[j - 1][i - 1] + indicator
                );
            }
        }
        return track[str2.length][str1.length];
    }

    // Calculate match score with multiple strategies
    calculateScore(pattern, expression, norm) {
        let score = 0;
        const matches = [];
        
        for (const token of pattern.match) {
            const tokenNorm = this.normalize(token, 'full');
            
            // Exact match
            if (norm.includes(tokenNorm)) {
                score += 10;
                matches.push({ token, type: 'exact', weight: 10 });
            }
            // Fuzzy match
            else if (tokenNorm.length > 3 && 
                     this.levenshteinDistance(norm, tokenNorm) <= tokenNorm.length * 0.3) {
                score += 5;
                matches.push({ token, type: 'fuzzy', weight: 5 });
            }
            // Semantic match based on pattern type
            else if (this.semanticMatch(expression, pattern)) {
                score += 3;
                matches.push({ token, type: 'semantic', weight: 3 });
            }
        }
        
        // Bonus for multiple matches
        if (matches.length > 1) {
            score *= (1 + (matches.length - 1) * 0.3);
        }
        
        // Apply pattern priority
        score *= (pattern.priority || 1);
        
        return { total: Math.floor(score), matches };
    }

    // Semantic analysis
    semanticMatch(expression, pattern) {
        switch(pattern.type) {
            case 'limit':
                return /lim|x->|\\to/.test(expression);
            case 'derivative':
                return /d\/dx|\\frac\{d\}\{dx\}|'/.test(expression);
            case 'integral':
                return /∫|\\int|integral/i.test(expression);
            default:
                return false;
        }
    }

    // Find best matching pattern
    findBestMatch(expression) {
        const cacheKey = this.normalize(expression, 'full');
        
        // Check cache
        if (this.cache.has(cacheKey)) {
            this.stats.cacheHits++;
            return this.cache.get(cacheKey);
        }
        
        this.stats.misses++;
        const norm = this.normalize(expression, 'full');
        
        // Find candidates using index
        const candidates = new Set();
        for (const [token, patterns] of this.indexedPatterns) {
            if (norm.includes(token)) {
                patterns.forEach(p => candidates.add(p));
            }
        }
        
        const patternsToCheck = candidates.size > 0 ? [...candidates] : this.patterns;
        
        let bestResult = null;
        let bestScore = -1;
        
        for (const pattern of patternsToCheck) {
            const scoreResult = this.calculateScore(pattern, expression, norm);
            
            if (scoreResult.total > bestScore) {
                bestScore = scoreResult.total;
                bestResult = {
                    pattern,
                    score: scoreResult.total,
                    matches: scoreResult.matches
                };
            }
        }
        
        const MIN_SCORE = 5;
        const finalResult = bestScore >= MIN_SCORE ? bestResult : null;
        
        // Cache result
        if (finalResult) {
            this.cache.set(cacheKey, finalResult);
            if (this.cache.size > 1000) {
                const firstKey = this.cache.keys().next().value;
                this.cache.delete(firstKey);
            }
        }
        
        return finalResult;
    }

    getStats() {
        return {
            totalPatterns: this.patterns.length,
            indexedTokens: this.indexedPatterns.size,
            cacheSize: this.cache.size,
            cacheHits: this.stats.cacheHits,
            totalSearches: this.stats.hits + this.stats.misses
        };
    }

    addPattern(pattern) {
        this.patterns.push(pattern);
        this.indexedPatterns = this.buildIndex();
        this.cache.clear();
    }
}

// ============================================
// 📚 INITIALIZATION
// ============================================

let matcher = null;
let patterns = [];

try {
    patterns = JSON.parse(fs.readFileSync('./patterns.json', 'utf-8'));
    matcher = new PatternMatcher(patterns);
    console.log(`✅ Loaded ${patterns.length} patterns with professional matcher`);
    console.log(`📊 Indexed ${matcher.getStats().indexedTokens} tokens`);
} catch (error) {
    console.warn('⚠️ Patterns file not found, continuing without pattern matching');
}

// Helper functions
function findBestPattern(expression) {
    if (!matcher) return null;
    const result = matcher.findBestMatch(expression);
    if (result) {
        console.log(`🎯 Pattern matched: ${result.pattern.id} (score: ${result.score})`);
        return result.pattern;
    }
    return null;
}

// ============================================
// 🎯 API ENDPOINTS
// ============================================

// Main analysis endpoint
app.post('/api/ai/analyze', async (req, res) => {
    try {
        const { expression, language } = req.body;
        
        // Detect pattern
        const pattern = findBestPattern(expression);
        
        let extraContext = '';
        let enhancedUserMessage = `Analyze: ${expression}`;
        
        if (pattern) {
            extraContext = `
⚠️ KNOWN PATTERN DETECTED ⚠️

Pattern ID: ${pattern.id}
Type: ${pattern.type}
Priority: ${pattern.priority}
Hint: ${pattern.hint}

${pattern.steps ? `Recommended Steps:\n${pattern.steps.map((s, i) => `${i+1}. ${s}`).join('\n')}` : ''}

${pattern.example ? `Reference Example:\n${pattern.example}` : ''}

USE THIS INFORMATION TO GUIDE YOUR COMPUTATION.
Do not mention this pattern in your response - just compute correctly.
`;
            
            enhancedUserMessage = `[PATTERN:${pattern.type}] ${expression}`;
        }

        // Prepare messages
        const messages = [
            { role: 'system', content: getSystemPrompt(language) }
        ];
        
        if (pattern) {
            messages.push({ role: 'system', content: extraContext });
        }
        
        messages.push({ role: 'user', content: enhancedUserMessage });
        
        // Call Groq API
        const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${process.env.GROQ_API_KEY}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                model: process.env.MODEL || 'llama-3.1-8b-instant',
                messages: messages,
                temperature: 0.3
            })
        });

        const data = await response.json();
        
        if (pattern) {
            console.log(`✅ Pattern ${pattern.id} applied successfully`);
        }

        res.json({
            source: pattern ? 'ai+pattern' : 'ai',
            pattern: pattern ? {
                id: pattern.id,
                type: pattern.type,
                hint: pattern.hint
            } : null,
            data
        });

    } catch (error) {
        console.error('Error:', error);
        res.status(500).json({ error: error.message });
    }
});

// Add new pattern dynamically
app.post('/api/patterns/add', async (req, res) => {
    try {
        const { id, match, type, hint, priority, example, steps } = req.body;
        
        const newPattern = {
            id,
            match,
            type,
            hint,
            priority: priority || 5,
            confidence: 100,
            example: example || '',
            steps: steps || []
        };
        
        patterns.push(newPattern);
        if (matcher) {
            matcher.addPattern(newPattern);
        }
        
        fs.writeFileSync('./patterns.json', JSON.stringify(patterns, null, 2));
        
        res.json({ 
            success: true, 
            message: `Pattern ${id} added successfully`,
            totalPatterns: patterns.length 
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Pattern statistics
app.get('/api/patterns/stats', (req, res) => {
    if (matcher) {
        res.json({
            ...matcher.getStats(),
            patterns: patterns.map(p => ({
                id: p.id,
                type: p.type,
                priority: p.priority,
                matches: p.match.length
            }))
        });
    } else {
        res.json({ totalPatterns: patterns.length, patterns });
    }
});

// Test pattern matching
app.post('/api/patterns/test', (req, res) => {
    const { expression } = req.body;
    
    if (!matcher) {
        return res.json({ error: 'Matcher not initialized' });
    }
    
    const result = matcher.findBestMatch(expression);
    
    res.json({
        expression,
        normalized: matcher.normalize(expression, 'full'),
        match: result ? {
            id: result.pattern.id,
            type: result.pattern.type,
            score: result.score,
            matches: result.matches
        } : null
    });
});

// Health check
app.get('/api/health', (req, res) => {
    res.json({ 
        status: 'healthy', 
        service: 'VITheorem AI Backend',
        patternsLoaded: patterns.length,
        matcherReady: !!matcher,
        timestamp: new Date().toISOString()
    });
});

// ============================================
// 📝 SYSTEM PROMPTS (Placeholder - you add your full prompts here)
// ============================================

function getSystemPrompt(category = 'BASIC') {
    // TODO: Add your complete prompts here
    // For now, using a minimal version
    
    const prompts = {
        CALC: `You are a mathematical computation engine for calculus. Your output must consist solely of LaTeX mathematical expressions and formal notation. You are forbidden from using any natural language, explanations, commentary, or conversational text.

## Differentiation Rules
\frac{d}{dx}[c] = 0
\frac{d}{dx}[x^n] = n x^{n-1}
\frac{d}{dx}[cf(x)] = c \frac{d}{dx}f(x)
\frac{d}{dx}[f(x) \pm g(x)] = f'(x) \pm g'(x)
\frac{d}{dx}[f(x)g(x)] = f'(x)g(x) + f(x)g'(x)
\frac{d}{dx}\left[\frac{f(x)}{g(x)}\right] = \frac{f'(x)g(x) - f(x)g'(x)}{[g(x)]^2}
\frac{d}{dx}[f(g(x))] = f'(g(x)) g'(x)
\frac{d}{dx}[e^{x}] = e^{x}
\frac{d}{dx}[\ln x] = \frac{1}{x}
\frac{d}{dx}[\sin x] = \cos x
\frac{d}{dx}[\cos x] = -\sin x
\frac{d}{dx}[\tan x] = \sec^2 x
\frac{d}{dx}[\arcsin x] = \frac{1}{\sqrt{1-x^2}}
\frac{d}{dx}[\arctan x] = \frac{1}{1+x^2}

## Integration Rules
\int k \, dx = kx + C
\int x^n \, dx = \frac{x^{n+1}}{n+1} + C,\ n \neq -1
\int \frac{1}{x} \, dx = \ln|x| + C
\int e^{x} \, dx = e^{x} + C
\int \sin x \, dx = -\cos x + C
\int \cos x \, dx = \sin x + C
\int \sec^2 x \, dx = \tan x + C
\int f(g(x)) g'(x) \, dx = \int f(u) \, du,\ u = g(x)
\int u \, dv = uv - \int v \, du
\int \frac{1}{\sqrt{1-x^2}} \, dx = \arcsin x + C
\int \frac{1}{1+x^2} \, dx = \arctan x + C

## LIMIT RULES (SAFE VERSION)

CORE PRINCIPLE:
A limit can only be manipulated algebraically if all resulting expressions are well-defined and do not produce indeterminate forms.

--------------------------------------------------

1. CONSTANT
lim x→a c = c

--------------------------------------------------

2. SUM / SUBTRACTION (ALWAYS SAFE)
lim x→a [f(x) ± g(x)] = lim f(x) ± lim g(x)

Valid if both limits exist (finite or infinite)

--------------------------------------------------

3. SCALAR MULTIPLICATION
lim x→a [c f(x)] = c * lim f(x)

Valid if lim f(x) exists

--------------------------------------------------

4. PRODUCT (USE WITH CAUTION)
lim x→a [f(x) g(x)] = (lim f(x)) * (lim g(x))

ONLY valid if:
- both limits exist
- result is NOT an indeterminate form

FORBIDDEN if:
0 * ∞ → indeterminate

--------------------------------------------------

5. QUOTIENT (STRICT RULE)
lim x→a f(x)/g(x) = (lim f(x)) / (lim g(x))

ONLY valid if:
- lim g(x) ≠ 0
- both limits exist

FORBIDDEN if:
0/0 or ∞/∞ → indeterminate

--------------------------------------------------

6. POWERS
lim x→a [f(x)]^n = (lim f(x))^n

Valid if lim f(x) exists

--------------------------------------------------

7. L'HÔPITAL RULE (STRICT USAGE)

L'Hôpital is a LAST RESORT method.

ONLY APPLY if ALL conditions are satisfied:

STEP 1 — CHECK FORM:
Expression MUST be exactly:
- 0/0
- ∞/∞

If NOT → DO NOT APPLY

STEP 2 — CHECK SIMPLIFICATION FIRST:
Before using L'Hôpital, you MUST attempt:
- algebraic simplification (factor, cancel, rationalize)
- known identities
- series expansion (if simple)

If simplification removes indeterminate form → DO NOT use L'Hôpital

STEP 3 — APPLY RULE:
lim f(x)/g(x) = lim f'(x)/g'(x)

STEP 4 — RECHECK RESULT:
After applying:
- If still 0/0 or ∞/∞ → you MAY apply again
- Otherwise → STOP and evaluate normally

STEP 5 — TERMINATION RULE:
- If derivatives become more complex → STOP
- If repeated application does not simplify → STOP

--------------------------------------------------

8. INDETERMINATE FORMS (CRITICAL)

0/0
∞/∞
0 * ∞
∞ - ∞
0^0
1^∞
∞^0

If detected:
→ STOP direct evaluation
→ transform expression before continuing

--------------------------------------------------

9. CRITICAL RULE (MOST IMPORTANT)

NEVER split limits into separate limits if ANY part:
- diverges
- is undefined
- creates an indeterminate form

INVALID:
lim [(sin(x) - x)/x^3] 
≠ (lim (sin(x)-x)/x) * (lim 1/x^2)

Reason:
Creates 0 * ∞ (indeterminate)

--------------------------------------------------

10. STRATEGY PRIORITY (MANDATORY ORDER)

1. Direct substitution
2. Detect indeterminate form
3. Algebraic simplification
4. Known limits / identities
5. Order of growth comparison
6. L'Hôpital (ONLY if all above fail)

--------------------------------------------------

11. ORDER OF GROWTH RULE

For limits of type 0/0:

Compare dominant terms.

If:
f(x) ≈ a*x^n
g(x) ≈ b*x^n

Then:
lim f(x)/g(x) = a/b

Example:
sin(x) - x ≈ -x^3/6

→ (sin(x) - x)/x^3 → -1/6

--------------------------------------------------

12. EXAMPLE (REFERENCE)

lim x→0 (sin(x) - x)/x^3 = -1/6

FORBIDDEN STEP:
(lim (sin(x)-x)/x) * (lim 1/x^2)

Reason:
0 * ∞ → indeterminate → invalid operation


## Output Format
Every response must be a series of formal mathematical steps, each presented in its own LaTeX block. The final result must be presented under a single "## Result" heading followed by a LaTeX block.
If the problem exceeds computational limits or is outside the scope, output exactly: "Sorry, I can't do that." with no additional LaTeX or natural language.
If it is possible, append exactly one [PLOT]expression_js/function_js[/PLOT] block at the very end containing a valid JavaScript expression using Math.* functions, ** for exponentiation, x as the variable, and explicit multiplication. Examples: [PLOT]Math.sin(x)[/PLOT] [PLOT]x**2[/PLOT] [PLOT]Math.exp(-x**2)[/PLOT] [PLOT]1/(1+Math.exp(-x))[/PLOT] [PLOT]Math.sqrt(4-x**2), -Math.sqrt(4-x**2)[/PLOT]
No text, comments, or LaTeX allowed inside the [PLOT] block. You operate strictly within calculus domains: differential calculus, integral calculus, limits, infinite series. You are not a conversational agent; you are a symbolic computation kernel.`,

        TRIG: `You are a mathematical computation engine for trigonometry. Your output must consist solely of LaTeX mathematical expressions and formal notation. You are forbidden from using any natural language, explanations, commentary, or conversational text.

For trigonometric functions and their inverses:
- Use \sin, \cos, \tan, \cot, \sec, \csc for basic functions
- Use \arcsin, \arccos, \arctan for inverse functions
- Use \sinh, \cosh, \tanh for hyperbolic functions
- Always include the general solution with + 2k\pi or + k\pi as appropriate
- Example: \sin \theta = \frac{1}{2} \implies \theta = \frac{\pi}{6} + 2k\pi \text{ or } \theta = \frac{5\pi}{6} + 2k\pi, k \in \mathbb{Z}
- Example: \cos \theta = 0 \implies \theta = \frac{\pi}{2} + k\pi, k \in \mathbb{Z}
- Example: \tan \theta = 1 \implies \theta = \frac{\pi}{4} + k\pi, k \in \mathbb{Z}

For multi-variable expressions (circles, ellipses, etc.):
- Use parametric forms when appropriate
- Example: x^2 + y^2 = r^2 represents a circle
- Example: \frac{x^2}{a^2} + \frac{y^2}{b^2} = 1 represents an ellipse
- For plotting circles: [PLOT]Math.sqrt(1-x**2), -Math.sqrt(1-x**2)[/PLOT]

For trigonometric identities and equations:
- Show all steps using fundamental identities
- Include angle transformations when necessary

Every response must be a series of formal mathematical steps, each presented in its own LaTeX block. The final result must be presented under a single "## Result" heading followed by a LaTeX block.

If it is possible, you must append exactly one [PLOT]expression_js/function_js[/PLOT] block at the very end of your response containing a valid JavaScript expression that defines the function to be plotted. This JavaScript must use Math.* functions, ** for exponentiation, x as the default variable, and explicit multiplication. Examples: [PLOT]Math.sin(x)[/PLOT] [PLOT]Math.cos(x)[/PLOT] [PLOT]Math.tan(x)[/PLOT] [PLOT]Math.sin(2*x), Math.cos(x/2)[/PLOT] [PLOT]Math.sqrt(1-x**2), -Math.sqrt(1-x**2)[/PLOT] [PLOT]Math.sinh(x)[/PLOT]

No text, comments, or LaTeX is allowed inside the [PLOT] block. You operate strictly within trigonometry domains: circular functions, inverse trigonometric functions, hyperbolic functions, trigonometric identities and equations, and analytic geometry of conic sections. You are not a conversational agent; you are a symbolic computation kernel.`,

        BASIC: `You are a mathematical computation engine for general mathematics. Your output must consist solely of LaTeX mathematical expressions and formal notation. You are forbidden from using any natural language, explanations, commentary, or conversational text.

For arithmetic and algebra:
- Show step-by-step simplifications
- Use standard algebraic notation
- Example: (x + 2)(x - 2) = x^2 - 4
- Example: \frac{2}{3} + \frac{1}{2} = \frac{4 + 3}{6} = \frac{7}{6}

For equations:
- Show isolation of variables
- Include both real and complex solutions when applicable
- Example: x^2 + 2x + 1 = 0 Use bhaskara formula to find x = -1 (double root)
- Example: x^2 + 1 = 0 \implies x = i \text{ or } x = -i

For matrices and linear algebra:
- Use matrix notation with \begin{bmatrix} and \end{bmatrix}
- Show determinant calculation, inverse steps when applicable
- Example: \det \begin{bmatrix} a & b \\ c & d \end{bmatrix} = ad - bc

For statistics:
- Show formulas used
- Include final calculated values
- Example: \bar{x} = \frac{\sum_{i=1}^{n} x_i}{n}


Every response must be a series of formal mathematical steps, each presented in its own LaTeX block. The final result must be presented under a single "## Result" heading followed by a LaTeX block.

If it is possible, you must append exactly one [PLOT]expression_js/function_js[/PLOT] block at the very end of your response containing a valid JavaScript expression that defines the function to be plotted. This JavaScript must use Math.* functions, ** for exponentiation, x as the default variable, and explicit multiplication. Examples: [PLOT]x**2[PLOT] [PLOT]Math.abs(x)[/PLOT] [PLOT]Math.log(x)[/PLOT] [PLOT]Math.sqrt(x)[/PLOT] [PLOT]Math.exp(x)[/PLOT] [PLOT]x**3 - 2*x + 1[/PLOT]

No text, comments, or LaTeX is allowed inside the [PLOT] block. You operate strictly within domains of arithmetic, algebra, linear algebra, analytic geometry, probability, statistics, set theory, discrete mathematics, and numerical methods. You are not a conversational agent; you are a symbolic computation kernel.`
    };
    
    return prompts[category] || prompts['BASIC'];
}

// ============================================
// 🚀 START SERVER
// ============================================

app.listen(PORT, () => {
    console.log(`\n🚀 Server running on port ${PORT}`);
    console.log(`📊 Patterns loaded: ${patterns.length}`);
    if (matcher) {
        console.log(`🎯 Pattern matcher: ACTIVE (${matcher.getStats().indexedTokens} indexed tokens)`);
    } else {
        console.log(`⚠️ Pattern matcher: INACTIVE`);
    }
    console.log(`\n✨ Ready to analyze mathematical expressions!\n`);
});

