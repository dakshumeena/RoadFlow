const BASE_URL = "http://localhost:5000/api";

const login = async (email, password) => {
    const response = await fetch(`${BASE_URL}/auth/login`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({ email, password })
    });

    const data = await response.json();

    if (!response.ok || !data.token) {
        throw new Error(`Login failed: ${email}`);
    }

    return data.token;
};

const scheduleRFI = async (token, engineer) => {
    const response = await fetch(
        `${BASE_URL}/rfis/28/schedule`,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`
            },
            body: JSON.stringify({
                scheduledAt: new Date(
                    Date.now() + 60 * 60 * 1000
                ).toISOString()
            })
        }
    );

    const data = await response.json();

    return {
        engineer,
        status: response.status,
        message: data.message
    };
};

const runTest = async () => {
    const [token1, token2] = await Promise.all([
        login(
            "engineer@roadflow.com",
            process.env.ENGINEER1_PASSWORD
        ),
        login(
            "engineer2@roadflow.com",
            process.env.ENGINEER2_PASSWORD
        )
    ]);

    console.log("Both engineers logged in");
    console.log("Sending simultaneous requests...");

    const results = await Promise.all([
        scheduleRFI(token1, "Senior Engineer"),
        scheduleRFI(token2, "Junior Engineer")
    ]);

    console.table(results);

    const success = results.filter(
        r => r.status === 200
    ).length;

    const conflicts = results.filter(
        r => r.status === 409
    ).length;

    if (success === 1 && conflicts === 1) {
        console.log("TEST PASSED");
    } else {
        console.log("TEST FAILED");
        process.exitCode = 1;
    }
};

runTest().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});