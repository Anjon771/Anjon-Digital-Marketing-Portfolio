# WordPress Conversion Guide

This guide describes how to convert the static HTML/CSS/JS portfolio website into a dynamic, fully self-editable WordPress site.

---

## 1. Stack Setup & Recommended Plugins

Install a fresh WordPress instance (running PHP 8.1+) and install the following:

- **Theme**: [Hello Elementor](https://wordpress.org/themes/hello-elementor/) (or Astra / GeneratePress)
- **Page Builder**: [Elementor](https://wordpress.org/plugins/elementor/) (Free version)
- **Custom Fields**: [Advanced Custom Fields (ACF)](https://wordpress.org/plugins/advanced-custom-fields/)
- **Custom Post Types**: [Custom Post Type UI (CPT UI)](https://wordpress.org/plugins/custom-post-type-ui/) (or use the php snippets below)
- **Forms**: [WPForms](https://wordpress.org/plugins/wpforms/) or [Contact Form 7](https://wordpress.org/plugins/contact-form-7/)
- **SMTP**: [WP Mail SMTP](https://wordpress.org/plugins/wp-mail-smtp/) (for reliable email delivery)
- **SEO**: [RankMath](https://wordpress.org/plugins/seo-by-rank-math/) or [Yoast SEO](https://wordpress.org/plugins/wordpress-seo/)
- **Performance**: [LiteSpeed Cache](https://wordpress.org/plugins/litespeed-cache/) or [WP Rocket](https://wprocket.me/)

---

## 2. Register Custom Post Types (CPT)

Add the following PHP code to your child theme's `functions.php` file (or use CPT UI / Code Snippets plugin):

```php
<?php
// Register Custom Post Type: Projects
function register_portfolio_projects_cpt() {
    $labels = [
        'name'                  => _x( 'Projects', 'Post Type General Name', 'textdomain' ),
        'singular_name'         => _x( 'Project', 'Post Type Singular Name', 'textdomain' ),
        'menu_name'             => __( 'Projects', 'textdomain' ),
        'all_items'             => __( 'All Projects', 'textdomain' ),
        'add_new_item'          => __( 'Add New Project', 'textdomain' ),
        'add_new'               => __( 'Add New', 'textdomain' ),
        'edit_item'             => __( 'Edit Project', 'textdomain' ),
        'update_item'           => __( 'Update Project', 'textdomain' ),
        'view_item'             => __( 'View Project', 'textdomain' ),
        'search_items'          => __( 'Search Project', 'textdomain' ),
    ];
    $args = [
        'label'                 => __( 'Project', 'textdomain' ),
        'labels'                => $labels,
        'supports'              => [ 'title', 'editor', 'thumbnail' ],
        'taxonomies'            => [ 'project_category' ],
        'hierarchical'          => false,
        'public'                => true,
        'show_ui'               => true,
        'show_in_menu'          => true,
        'menu_position'         => 5,
        'menu_icon'             => 'dashicons-portfolio',
        'show_in_admin_bar'     => true,
        'show_in_nav_menus'     => true,
        'can_export'            => true,
        'has_archive'           => true,
        'exclude_from_search'   => false,
        'publicly_queryable'    => true,
        'capability_type'       => 'post',
        'show_in_rest'          => true, // Enable Gutenberg editor
    ];
    register_post_type( 'projects', $args );
}
add_action( 'init', 'register_portfolio_projects_cpt', 0 );

// Register Taxonomy for Projects: Project Categories
function register_project_taxonomies() {
    $labels = [
        'name'              => _x( 'Categories', 'taxonomy general name', 'textdomain' ),
        'singular_name'     => _x( 'Category', 'taxonomy singular name', 'textdomain' ),
        'search_items'      => __( 'Search Categories', 'textdomain' ),
        'all_items'         => __( 'All Categories', 'textdomain' ),
        'edit_item'         => __( 'Edit Category', 'textdomain' ),
        'update_item'       => __( 'Update Category', 'textdomain' ),
        'add_new_item'      => __( 'Add New Category', 'textdomain' ),
        'new_item_name'     => __( 'New Category Name', 'textdomain' ),
        'menu_name'         => __( 'Categories', 'textdomain' ),
    ];
    $args = [
        'hierarchical'      => true,
        'labels'            => $labels,
        'show_ui'           => true,
        'show_admin_column' => true,
        'query_var'         => true,
        'rewrite'           => [ 'slug' => 'project-category' ],
        'show_in_rest'      => true,
    ];
    register_taxonomy( 'project_category', [ 'projects' ], $args );
}
add_action( 'init', 'register_project_taxonomies', 0 );

// Register Custom Post Type: Testimonials
function register_portfolio_testimonials_cpt() {
    $labels = [
        'name'                  => _x( 'Testimonials', 'Post Type General Name', 'textdomain' ),
        'singular_name'         => _x( 'Testimonial', 'Post Type Singular Name', 'textdomain' ),
        'menu_name'             => __( 'Testimonials', 'textdomain' ),
        'all_items'             => __( 'All Testimonials', 'textdomain' ),
        'add_new_item'          => __( 'Add New Testimonial', 'textdomain' ),
        'add_new'               => __( 'Add New', 'textdomain' ),
        'edit_item'             => __( 'Edit Testimonial', 'textdomain' ),
        'view_item'             => __( 'View Testimonial', 'textdomain' ),
    ];
    $args = [
        'label'                 => __( 'Testimonial', 'textdomain' ),
        'labels'                => $labels,
        'supports'              => [ 'title' ],
        'hierarchical'          => false,
        'public'                => true,
        'show_ui'               => true,
        'show_in_menu'          => true,
        'menu_position'         => 6,
        'menu_icon'             => 'dashicons-testimonial',
        'has_archive'           => false,
        'show_in_rest'          => true,
    ];
    register_post_type( 'testimonials', $args );
}
add_action( 'init', 'register_portfolio_testimonials_cpt', 0 );
```

---

## 3. Register ACF Fields & Options Page

Enable the **ACF Options Page** by adding this to your `functions.php`:

```php
if( function_exists('acf_add_options_page') ) {
    acf_add_options_page(array(
        'page_title'    => 'Site Settings',
        'menu_title'    => 'Site Settings',
        'menu_slug'     => 'site-settings',
        'capability'    => 'edit_posts',
        'redirect'      => false
    ));
}
```

### ACF Configurations to Create:

1. **Option Group: Social Media Links** (Location: Options Page)
   - `facebook_url` (URL)
   - `instagram_url` (URL)
   - `linkedin_url` (URL)
   - `twitter_url` (URL)
   - `github_url` (URL)
   - `linktree_url` (URL)

2. **Option Group: Contact Settings** (Location: Options Page)
   - `contact_email` (Email)
   - `contact_phone` (Text)
   - `cv_pdf` (File — Allowed Type: PDF)

3. **Option Group: Homepage Stats** (Location: Options Page)
   - `stat_years_experience` (Number)
   - `stat_projects_completed` (Number)
   - `stat_happy_clients` (Number)
   - `stat_client_satisfaction` (Number)

4. **Post Group: Project Extra Details** (Location: Post Type = `projects`)
   - `live_project_url` (URL)
   - short_description (Textarea)
   - technologies_used (Text)

5. **Post Group: Testimonial Details** (Location: Post Type = `testimonials`)
   - client_title_company (Text)
   - quote_text (Textarea)
   - client_photo (Image — Return type: Image ID or URL)

---

## 4. Recreating the Single Scroll Layout in Elementor

1. Go to **Pages → Add New**, title it "Home", set page template to **Elementor Canvas** (for a clean blank layout).
2. Set the global colors and typography in Elementor to match our Design System:
   - Primary Background: `#0B0F19`
   - Card Background: `#111827`
   - Font family: `Poppins` for Headings, `Inter` for Body text.
   - Text color: `#FFFFFF` (headings), `#9CA3AF` (body text).
3. Import the CSS files (`css/index.css`) into Elementor's Custom CSS settings or child theme stylesheet.
4. Recreate each section inside the editor:
   - **Hero & About**: Add text/headings/buttons, use the dynamic tags feature in Elementor to fetch ACF dynamic values like global stats from the options page.
   - **Portfolio & Testimonials**: Use an Elementor Query/Loop Builder (or custom shortcode/PHP template) to loop over CPT posts:
     - For **Projects**: Fetch `projects` CPT, output project titles, custom fields, featured images, and apply the filtering JS/CSS styles.
     - For **Testimonials**: Query the `testimonials` CPT, rendering them inside the HTML carousel template.

---

## 5. Contact Form Integration

1. Create a form with **Contact Form 7** or **WPForms** containing:
   - Name (`text`)
   - Email (`email`)
   - Subject (`text`)
   - Message (`textarea`)
2. Configure **WP Mail SMTP** with a mail provider (SendGrid, Mailgun, SMTP, Gmail) to ensure contact emails bypass spam filters and deliver reliably.
3. Replace the static HTML form in the site layout with the shortcode generated by your contact form plugin.

---

## 6. Theme Templates (Advanced: Querying CPTs in PHP)

If building custom PHP templates instead of Elementor widgets, you can use these loops:

### Projects CPT Loop (Shortcode)
```php
function portfolio_projects_grid_shortcode() {
    $args = array(
        'post_type' => 'projects',
        'posts_per_page' => -1,
        'orderby' => 'menu_order',
        'order' => 'ASC'
    );
    $query = new WP_Query($args);
    ob_start();
    if($query->have_posts()) :
        echo '<div class="projects-grid">';
        while($query->have_posts()) : $query->the_post();
            $cats = get_the_terms(get_the_ID(), 'project_category');
            $cat_slugs = array();
            if ($cats) {
                foreach($cats as $cat) {
                    $cat_slugs[] = $cat->slug;
                }
            }
            $cat_class = implode(' ', $cat_slugs);
            $short_desc = get_field('short_description');
            $live_url = get_field('live_project_url');
            ?>
            <div class="project-card reveal <?php echo esc_attr($cat_class); ?>" data-category="<?php echo esc_attr(implode(',', $cat_slugs)); ?>">
                <div class="project-image-wrapper">
                    <?php if (has_post_thumbnail()) : the_post_thumbnail('medium_large', array('class' => 'project-image')); endif; ?>
                </div>
                <div class="project-info">
                    <h3 class="project-title"><?php the_title(); ?></h3>
                    <p class="project-description"><?php echo esc_html($short_desc); ?></p>
                    <a href="<?php echo esc_url($live_url ? $live_url : get_permalink()); ?>" class="project-link" target="_blank">
                        View Project
                    </a>
                </div>
            </div>
            <?php
        endwhile;
        echo '</div>';
    endif;
    wp_reset_postdata();
    return ob_get_clean();
}
add_shortcode('portfolio_projects', 'portfolio_projects_grid_shortcode');
```
