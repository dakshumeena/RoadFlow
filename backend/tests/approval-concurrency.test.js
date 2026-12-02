const BASE_URL = "http://localhost:5000/api";

const login = async () => {
    const response = await fetch(`${BASE_URL}/auth/login`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            email: "engineer@roadflow.com",
            password: process.env.ENGINEER1_PASSWORD
        })
    });

    const data = await response.json();

    if (!response.ok || !data.token) {
        throw new Error("Login failed");
    }

    return data.token;
};

const approveRFI = async (token, request) => {
    const response = await fetch(
        `${BASE_URL}/rfis/29/approve`,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`
            },
            body: JSON.stringify({
                decisions: [
                    {
                        startChainage: 21000,
                        endChainage: 23000,
                        status: "APPROVED",
                        remarks: "Concurrency test"
                    }
                ]
            })
        }
    );

    const data = await response.json();

    return {
        request,
        status: response.status,
        message: data.message
    };
};

const runTest = async () => {
    const token = await login();

    console.log("Engineer logged in");
    console.log("Sending simultaneous approval requests...");

    const results = await Promise.all([
        approveRFI(token, "Browser 1"),
        approveRFI(token, "Browser 2")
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