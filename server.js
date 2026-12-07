const express = require("express");
const nunjucks = require("nunjucks");

const app = express();
const path = require("path");
const fs = require("fs");
const multiparty = require("multiparty");

const PORT = process.env.PORT || 3000;

nunjucks.configure([
    path.join(__dirname, "views"),
    path.join(__dirname, "pages")
], {
    autoescape: true,
    express: app,
    noCache: true
});


app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.text());

/*
Static files
*/
//serve static files from different directories
app.use(express.static(path.join(__dirname, "images")));
app.use(express.static(path.join(__dirname, "styles")));
app.use(express.static(path.join(__dirname, "public")));
app.use(express.static(path.join(__dirname, "docs")));

/*
Routing and rendering of server pages
*/
//socials links will be used in: /home
const socials = [
    { name: "Instagram", url: "https://www.instagram.com" },
    { name: "TikTok", url: "https://www.tiktok.com/en/" },
    { name: "Facebook", url: "https://www.facebook.com" }
];

app.get("/", (req, res) => {
    res.render("home.html", {
        activePage: "home",
        socials
    });
});

app.get("/home", (req, res) => {
    res.render("home.html", {
        activePage: "home",
        socials
    });
})

app.get("/account", (req, res) => {
    res.render("account.html", {
        activePage: "account"
    });
})

app.get('/application', (req, res) => {
    res.render("application.html", {
        activePage: "application"
    });
})

app.get('/feedback', (req, res) => {
    res.render("feedback.html", {
        activePage: "feedback"
    });
})

// protected page
app.get('/profile', (req, res) => {
    // validate user via cookie
    // validate user auth
    // si todo está ok, continuar...
    // si usuario no existe, redirect


    res.render("profile.html");
})

/*
Query parameters
*/
//display different kinds of photos based on url
app.get('/album', (req, res) => {
    const type = req.query.type;
    //redirect user to the different pages containing the photos they requested
    if (type === "groups") {
        res.render("groupPhotos.html", {
            activePage: "album"
        });
    } else if (type === "performances") {
        res.render("perfPhotos.html", {
            activePage: "album"
        });
    } else {
        res.render("album.html", {
            activePage: "album"
        });
    }
});

/*
Course website appearance
*/
//let image and name be displayed in classroom server
app.get('/api/getImage', (req, res) => {
    res.set('Access-Control-Allow-Origin', '*');
    res.sendFile(path.join(__dirname, "images", "banner.jpeg"));
});

app.get('/api/getName', (req, res) => {
    res.set('Access-Control-Allow-Origin', '*');
    res.json({ name: 'Tempo' });
});

/*
Log in handler
Ajax implementation to prevent page to reload usising Fetch in account and home pages
*/
//check if login is valid by testing it against a provided password
app.post('/login', (req, res) => {
    const password = req.body.psw;
    const validPassword = "123Tempo";
//show different messages without reloading the page
    if (password === validPassword) {
        res.send(JSON.stringify({
            message: "Log in Success "
        }))
    } else {
        res.send(JSON.stringify({
            message: "Incorrect Password"
        }))
    }
})

/*
Route parameters
*/
//let user download the recruitment form from the server
app.get('/public/:filename', (req, res) => {
    let file = req.params.filename;
    let filepath = path.join(__dirname, "public", file);
    //check if file actually exists
    if (!fs.existsSync(filepath)) {
        res.status(404).sendFile(__dirname + '/pages/404.html');
        return;
    }
    //if an error occurs display the error message
    res.download(filepath, file, (err) => {
        if (err) {
            console.log("Download error");
            res.write(`Error downloading the file ${file}`)
            res.end();
        }
    })
});

/*
Handle form data (application form)
Ajax implementation to prevent page to reload using Fetch in application page
*/
//fields that are accepted
const validFields = {
    name: " ",
    dob: " ",
    email: " ",
    phone: " ",
    myFile: "application/pdf"
};

//let user upload forms to docs folder in the server
app.get('/application/form', (req, res) => {
    res.sendFile(path.join(__dirname, "pages", "application.html"))
});

app.post('/submitted', (req, res) => {
    let form = new multiparty.Form({ autoFields: true });
    let invalidFileType = false;

    //check the fields of the form to be uploaded
    form.on("field", (name, value) => {
        Object.keys(validFields).forEach((valid_name) => {
            if (valid_name === name) {
                validFields[valid_name] = value;
            }
        });
    });

    //check if file has the correct name, type and size
    form.on("part", (part) => {
        console.log(part.headers);
        if (part.headers["content-type"] !== "application/pdf") {
            invalidFileType = true;
            part.resume();
            return
        }
        if (part.name !== "myFile") {
            part.resume();
            return
        }

        //save file in docs folder
        part.pipe(fs.createWriteStream(path.join(__dirname, "./docs", part.filename)));
        console.log("File saved");
    });

    //send message about submitted form without reloading the page
    form.on("close", () => {
        if (invalidFileType) {
            res.status(400).json({
                message: "Invalid file type, must be PDF"
            });
            return;
        }

        res.json({
            message: "Form submitted successfully"
        });
    });
    //body parser
    form.parse(req);
});

//feedback form submission handler
const feedbackFields = {
    name: " ",
    dob: " ",
    email: " ",
    phone: " "
};

//once form is submitted, load thanks page
app.post('/thanks', (req, res) => {
    let form = new multiparty.Form({ autoFields: true });
    //check the fields of the form to be uploaded
    form.on("fields", (name, value) => {
        Object.keys(feedbackFields).forEach((valid_name) => {
            if (valid_name === name) {
                feedbackFields[valid_name] = value;
            }
        });
    });
    form.on("close", () => {
        res.render("thanks.html");
    });
    form.parse(req);
});

/*
Custom codes
*/
//custom 404
app.use((req, res) => {
    res.status(404).sendFile(__dirname + '/pages/404.html');
});

//custom 500
app.use((req, res) => {
    res.status(500).sendFile(__dirname + '/pages/500.html');
})

/*
Console
*/
app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server listening on port ${PORT}`);
});


